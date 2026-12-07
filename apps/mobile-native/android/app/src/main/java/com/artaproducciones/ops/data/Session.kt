package com.artaproducciones.ops.data

import android.annotation.SuppressLint
import android.content.Context
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.data.api.LoginBody
import com.artaproducciones.ops.data.api.LoginResponse
import com.artaproducciones.ops.data.api.UserDto
import com.artaproducciones.ops.data.api.VerifyLoginBody
import com.artaproducciones.ops.data.api.WebSessionBridge
import com.artaproducciones.ops.data.api.userMessage
import com.artaproducciones.ops.data.realtime.RealtimeClient
import com.artaproducciones.ops.demo.DemoMode
import com.artaproducciones.ops.location.LocationTracker
import com.artaproducciones.ops.push.ArtaPushRenderer
import com.artaproducciones.ops.push.PushRegistration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import retrofit2.HttpException

/** Sesión de la app: quién entró y el ciclo login → push/socket → logout. */
// Solo guarda applicationContext (vive lo que el proceso): no fuga ninguna Activity.
@SuppressLint("StaticFieldLeak")
object Session {
    sealed interface State {
        data object Loading : State
        data object SignedOut : State
        data class SignedIn(val user: UserDto) : State
    }

    sealed interface LoginResult {
        data object Success : LoginResult
        data class NeedsCode(val challengeId: String) : LoginResult
        /** La organización exige 2FA y la persona no lo ha configurado: se hace en la web. */
        data object NeedsEnrollment : LoginResult
        data class Error(val message: String) : LoginResult
    }

    private const val PREFS = "arta_session"
    private const val KEY_USER = "user"

    private lateinit var app: Context
    private val _state = MutableStateFlow<State>(State.Loading)
    val state: StateFlow<State> = _state

    val currentUser: UserDto? get() = (state.value as? State.SignedIn)?.user

    fun init(context: Context) {
        app = context.applicationContext
        ActiveEntity.init(app)
    }

    /** Al abrir la app: con cookie guardada se confirma con `/auth/me`; sin red se usa el último usuario. */
    suspend fun restore() {
        // Modo demo por extras de arranque (capturas de tienda, solo debug): dentro como la persona
        // de las fixtures, sin cookie ni login.
        if (DemoMode.isActive) {
            // R12: recrear la actividad (girar el teléfono) vuelve a llamar aquí con la sesión de muestra ya abierta: no se repite la
            // entrada (que además devolvía la entidad a Arta y, si la corutina se cancelaba a medias, apagaba el demo).
            if (_state.value is State.SignedIn) return
            demoSignIn()
            return
        }
        if (!ApiClient.hasSession()) {
            _state.value = State.SignedOut
            return
        }
        try {
            val user = ApiClient.api.me().user
            signedIn(user)
        } catch (e: CancellationException) {
            // La actividad se recreó a medias (rotación): la nueva vuelve a restaurar; esta no decide nada.
            throw e
        } catch (e: HttpException) {
            if (e.code() == 401) expire() else cachedUser()?.let { signedIn(it) } ?: run { _state.value = State.SignedOut }
        } catch (e: Exception) {
            cachedUser()?.let { signedIn(it) } ?: run { _state.value = State.SignedOut }
        }
    }

    /**
     * Botón «Explorar ARTA con datos de muestra» (pantalla de entrada): la app entera con datos
     * ficticios, sin cuenta ni red. No guarda nada ni abre socket/push; «Salir» de la pastilla o
     * «Cerrar sesión» vuelven a la entrada ([exitDemo]).
     */
    suspend fun enterDemo() {
        DemoMode.activateFromLogin()
        demoSignIn()
    }

    /** Dentro como la persona de `fixtures/auth__me.json` (lo contesta el interceptor del demo). */
    private suspend fun demoSignIn() {
        val user = try {
            ApiClient.api.me().user
        } catch (e: CancellationException) {
            // R12 (defecto 5): `runCatching` también atrapaba la cancelación. Al girar el teléfono justo al abrir el demo, la actividad
            // vieja moría con esta llamada en el aire, se leía como «falló», se apagaba el demo y las capturas horizontales del Perfil salían
            // con la Entrada («Entra a tu cuenta»). Cancelar no es fallar: se propaga y la actividad nueva repite la entrada.
            throw e
        } catch (e: Exception) {
            DemoMode.deactivate()
            _state.value = State.SignedOut
            return
        }
        signedIn(user)
    }

    /**
     * «Salir» del modo demo: se apaga, se olvida lo que se cambió en él y vuelve a la entrada. La
     * sesión real que hubiera guardada en el teléfono no se toca.
     */
    fun exitDemo() {
        if (!DemoMode.isActive) return
        ActiveEntity.reset()
        LocationTracker.onDemoExit()
        _state.value = State.SignedOut
        DemoMode.deactivate()
    }

    suspend fun login(email: String, password: String): LoginResult =
        handle { ApiClient.api.login(LoginBody(email.trim(), password)) }

    suspend fun verifyCode(challengeId: String, code: String): LoginResult =
        handle { ApiClient.api.verifyLogin(VerifyLoginBody(challengeId, code.filter { it.isDigit() })) }

    private suspend fun handle(call: suspend () -> LoginResponse): LoginResult = try {
        val res = call()
        when {
            res.requires2fa == true && !res.challengeId.isNullOrBlank() -> LoginResult.NeedsCode(res.challengeId)
            res.requiresTotpEnrollment == true -> LoginResult.NeedsEnrollment
            else -> {
                // La respuesta del login trae un usuario parcial: el completo sale de /auth/me.
                val user = runCatching { ApiClient.api.me().user }.getOrNull() ?: res.user
                if (user == null) LoginResult.Error("No se pudo abrir la sesión") else {
                    signedIn(user)
                    LoginResult.Success
                }
            }
        }
    } catch (e: Exception) {
        LoginResult.Error(e.userMessage())
    }

    private fun signedIn(user: UserDto) {
        // Antes del estado: la primera pantalla ya pide con la entidad (y el color) de esta persona.
        ActiveEntity.bind(user, save = !DemoMode.isActive)
        // Modo demo: la sesión ficticia vive solo en memoria; no pisa la guardada ni abre socket/push.
        if (DemoMode.isActive) {
            _state.value = State.SignedIn(user)
            LocationTracker.onDemoEntered()
            return
        }
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(
                KEY_USER,
                JSONObject()
                    .put("id", user.id)
                    .put("fullName", user.fullName)
                    .put("email", user.email)
                    .put("roleKey", user.roleKey)
                    .put("entities", JSONArray(user.entities))
                    .put("permissions", JSONArray(user.permissions))
                    .toString(),
            )
            .apply()
        _state.value = State.SignedIn(user)
        RealtimeClient.connect()
        PushRegistration.registerAsync(app)
        LocationTracker.onSignedIn(app, user)
    }

    /** [sessionRejected]: no lo pidió la persona, el API ya la rechazó (la vista web lo detecta con un 401). */
    suspend fun logout(sessionRejected: Boolean = false) {
        // Modo demo: nada que dar de baja en el servidor; solo apagar el demo.
        if (DemoMode.isActive) {
            exitDemo()
            return
        }
        // Se detiene todo y se vacía la cola de esta persona, antes de cualquier espera de red. Con la
        // sesión rechazada la cola se queda, como en `expire`: se manda si vuelve a entrar la misma persona.
        if (!sessionRejected) LocationTracker.onLogout(app)
        // Primero la baja del token: después ya no hay cookie para autorizarla.
        withTimeoutOrNull(5_000) { PushRegistration.unregister(app) }
        withTimeoutOrNull(5_000) { runCatching { ApiClient.api.logout() } }
        clearLocal()
    }

    /** 401 del API: la sesión se venció o se revocó en «Sesiones» de la web. */
    fun expire() {
        if (_state.value is State.SignedOut) return
        if (DemoMode.isActive) {
            exitDemo()
            return
        }
        clearLocal()
    }

    private fun clearLocal() {
        // La entidad elegida queda guardada por usuario; solo se vuelve al dorado de la pantalla de entrada.
        ActiveEntity.reset()
        RealtimeClient.disconnect()
        LocationTracker.onSessionEnded(app)
        ApiClient.cookies.clear()
        WebSessionBridge.clear()
        ArtaPushRenderer.clearAll(app)
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
        _state.value = State.SignedOut
    }

    private fun cachedUser(): UserDto? {
        val raw = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_USER, null) ?: return null
        return runCatching {
            val o = JSONObject(raw)
            fun list(key: String) = o.optJSONArray(key)?.let { a -> (0 until a.length()).map { a.optString(it) } }.orEmpty()
            UserDto(
                id = o.getString("id"),
                fullName = o.optString("fullName"),
                email = o.optString("email"),
                roleKey = o.optString("roleKey"),
                entities = list("entities"),
                permissions = list("permissions"),
            )
        }.getOrNull()
    }
}
