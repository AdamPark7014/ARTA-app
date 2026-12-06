package com.artaproducciones.ops.data.api

import android.content.Context
import android.os.Build
import com.artaproducciones.ops.BuildConfig
import com.artaproducciones.ops.demo.DemoMode
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import org.json.JSONObject
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Único cliente HTTP de la app. Sesión por cookies + doble envío de CSRF: en
 * cada petición que modifica algo se copia la cookie `arta_csrf` al header
 * `x-csrf-token`, exactamente como hace la web.
 */
object ApiClient {
    private val SAFE_METHODS = setOf("GET", "HEAD", "OPTIONS")

    val baseUrl: String = BuildConfig.API_BASE_URL.trimEnd('/') + "/"

    /** Origen sin `/api`: ahí viven los adjuntos (`/uploads/...`) y el socket (`/api/socket.io`). */
    val origin: String = baseUrl.toHttpUrl().let { u ->
        val port = if (u.port == HttpUrl.defaultPort(u.scheme)) "" else ":${u.port}"
        "${u.scheme}://${u.host}$port"
    }

    val originUrl: HttpUrl get() = origin.toHttpUrl()

    lateinit var cookies: PersistentCookieJar
        private set
    lateinit var http: OkHttpClient
        private set
    lateinit var api: ArtaApi
        private set

    private val _unauthorized = MutableSharedFlow<Unit>(extraBufferCapacity = 1)
    /** 401 en cualquier llamada: la sesión se venció o la cerraron desde otro lado. */
    val unauthorized: SharedFlow<Unit> = _unauthorized

    /** `ArtaApp/0.1.0 (Android 14; samsung SM-A536B)`: el API lo registra como «Móvil». */
    val userAgent: String by lazy {
        val model = listOf(Build.MANUFACTURER, Build.MODEL).filter { !it.isNullOrBlank() }.joinToString(" ")
        "ArtaApp/${BuildConfig.VERSION_NAME} (Android ${Build.VERSION.RELEASE}; $model)"
    }

    @Synchronized
    fun init(context: Context) {
        if (::api.isInitialized) return
        cookies = PersistentCookieJar(context)
        val logging = HttpLoggingInterceptor().apply {
            level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BASIC else HttpLoggingInterceptor.Level.NONE
        }
        http = OkHttpClient.Builder()
            .cookieJar(cookies)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(60, TimeUnit.SECONDS)
            // Modo demo: primero de la cadena; apagado deja pasar todo, encendido nada sale a la red.
            .addInterceptor(DemoMode.interceptor(context))
            .addInterceptor { chain ->
                val req = chain.request()
                val builder = req.newBuilder().header("User-Agent", userAgent)
                if (req.method.uppercase() !in SAFE_METHODS) {
                    cookies.cookieValue("arta_csrf", req.url)?.let { builder.header("x-csrf-token", it) }
                }
                val res = chain.proceed(builder.build())
                val isLogin = req.url.encodedPath.contains("/auth/login") || req.url.encodedPath.contains("/auth/2fa")
                if (res.code == 401 && !isLogin) _unauthorized.tryEmit(Unit)
                res
            }
            .addInterceptor(logging)
            .build()
        val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
        api = Retrofit.Builder()
            .baseUrl(baseUrl)
            .client(http)
            .addConverterFactory(MoshiConverterFactory.create(moshi))
            .build()
            .create(ArtaApi::class.java)
    }

    fun hasSession(): Boolean = ::cookies.isInitialized && cookies.hasSession(originUrl)

    /** `/uploads/x.jpg` → URL absoluta del mismo host (la cookie de sesión la autoriza). */
    fun resolveUrl(path: String): String = when {
        path.startsWith("http://") || path.startsWith("https://") -> path
        path.startsWith("/") -> origin + path
        else -> "$origin/$path"
    }
}

/** Los textos propios de la app para un error (no los del servidor): una sola fuente para [userMessage] y para las pantallas de error. */
object ApiMessages {
    const val SESSION_ENDED = "Tu sesión terminó. Vuelve a entrar."
    const val NO_PERMISSION = "No tienes permiso para esto."
    const val GONE = "Ya no existe."
    const val SERVER_PROBLEM = "El servidor tuvo un problema. Intenta de nuevo."
    const val OFFLINE = "Sin conexión. Revisa tu internet."

    /** Lo que dice una pantalla que no pudo cargar cuando no hay un mensaje propio útil (R9, defecto 4). */
    const val LOAD_FAILED_TITLE = "No pudimos cargar esto"
    const val LOAD_FAILED_HELP = "Revisa tu conexión e inténtalo de nuevo."

    /** Los mensajes propios que sí dicen algo distinto y útil en una pantalla de error. */
    private val OWN = setOf(SESSION_ENDED, NO_PERMISSION, GONE, OFFLINE)

    /**
     * R9 (defecto 4): el texto de una pantalla de error. Un mensaje del servidor («Internal server error», «Error simulado…») no es para
     * el usuario: solo pasan los textos propios de arriba; todo lo demás se dice con [LOAD_FAILED_HELP]. El detalle técnico va al log.
     */
    fun loadErrorText(message: String?): String = if (message != null && message in OWN) message else LOAD_FAILED_HELP
}

/**
 * Mensaje legible de un error del API (Nest manda `{ message }`, a veces lista). Un error del servidor (5xx) nunca enseña el texto
 * que mandó el servidor («Internal server error»): es técnico; se registra y el usuario lee [ApiMessages.SERVER_PROBLEM].
 */
fun Throwable.userMessage(): String = when (this) {
    is HttpException -> {
        val raw = runCatching { response()?.errorBody()?.string() }.getOrNull().orEmpty()
        val msg = runCatching {
            val o = JSONObject(raw)
            o.optJSONArray("message")?.let { arr -> (0 until arr.length()).joinToString(". ") { arr.optString(it) } }
                ?: o.optString("message")
        }.getOrNull()
        when {
            code() >= 500 -> {
                android.util.Log.w("ArtaApi", "Error ${code()} del servidor: ${msg.orEmpty()}")
                ApiMessages.SERVER_PROBLEM
            }
            !msg.isNullOrBlank() -> msg
            code() == 401 -> ApiMessages.SESSION_ENDED
            code() == 403 -> ApiMessages.NO_PERMISSION
            code() == 404 -> ApiMessages.GONE
            else -> "Error ${code()}"
        }
    }
    is IOException -> ApiMessages.OFFLINE
    else -> message ?: "Algo salió mal"
}
