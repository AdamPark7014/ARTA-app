package com.artaproducciones.ops

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.lifecycleScope
import com.artaproducciones.ops.data.ActiveEntity
import com.artaproducciones.ops.data.BizEntity
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.data.api.ApiClient
import com.artaproducciones.ops.demo.DemoLaunch
import com.artaproducciones.ops.demo.DemoMode
import com.artaproducciones.ops.push.ArtaPushRenderer
import com.artaproducciones.ops.ui.ArtaApp
import com.artaproducciones.ops.ui.DeepLink
import com.artaproducciones.ops.ui.theme.ArtaTheme
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** Velo de la barra de navegación cuando el sistema no sabe pintar íconos oscuros (el de AndroidX). */
private val NAV_DARK_SCRIM = Color.argb(0x80, 0x1b, 0x1b, 0x1b)

/** Fondo de la ventana por entidad (lo que asoma antes de que Compose pinte o al rotar). */
private val WINDOW_ARTA = Color.rgb(0xF7, 0xF6, 0xF3)
private val WINDOW_AUDITORIO = Color.rgb(0x08, 0x08, 0x0A)

/** El sistema cancela el aviso tocado justo después de abrir la app; entonces se limpian los resúmenes. */
private const val SWEEP_AFTER_TAP_MS = 900L

class MainActivity : ComponentActivity() {
    /** Destino pendiente de un aviso tocado; la navegación lo consume y lo limpia. */
    private val pendingLink = MutableStateFlow<DeepLink?>(null)

    private val askNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splash = installSplashScreen()
        // Borde a borde (Android 15 lo exige con targetSdk 35+): antes de `super.onCreate`, como indica AndroidX, para que la primera
        // ventana ya salga sin barras opacas. Los colores de las barras los pone `enableEdgeToEdge` (el tema ya no fija
        // `statusBarColor` ni `navigationBarColor`, obsoletos) y cada pantalla respeta sus insets.
        applySystemBars(ActiveEntity.current)
        super.onCreate(savedInstanceState)
        splash.setKeepOnScreenCondition { Session.state.value is Session.State.Loading }
        // Solo debug: `--ez arta_demo true` enciende el modo demo; tiene que ir antes de restaurar la sesión.
        val demoLink = demoLaunch(intent)
        lifecycleScope.launch { Session.restore() }
        // Al recrear (rotación) el sistema vuelve a entregar el mismo intent: no se reabre el aviso.
        if (savedInstanceState == null) handle(intent, demoLink)
        setContent {
            // ARTA es clara y Auditorio oscura sin importar el modo del teléfono: los íconos de
            // las barras siguen a la entidad (con el estilo automático salían del color del fondo).
            val entity = ActiveEntity.current
            // `onCreate` ya aplicó la entidad de arranque: aquí solo cuando cambia. Volver a aplicarla en la primera composición pisaba
            // los íconos claros que ponen `LightStatusIconsOverCover` (Evento, Perfil) al recrear la actividad con la pantalla abierta.
            var applied by remember { mutableStateOf(entity) }
            LaunchedEffect(entity) {
                if (entity != applied) {
                    applied = entity
                    applySystemBars(entity)
                }
            }
            ArtaTheme {
                ArtaApp(pendingLink = pendingLink, onLinkConsumed = { pendingLink.value = null })
            }
        }
        // El permiso de avisos se pide con una sesión real (como iOS): nunca en la entrada ni en el
        // modo demo, que no registra el teléfono para push.
        lifecycleScope.launch {
            Session.state.first { it is Session.State.SignedIn && !DemoMode.isActive }
            requestNotificationPermission()
        }
    }

    /** Extras de las capturas de tienda: solo en debug (en la de tienda cualquier app podría mandarlos). */
    private fun demoLaunch(intent: Intent): DeepLink? = if (BuildConfig.DEBUG) DemoLaunch.onIntent(intent) else null

    private fun applySystemBars(entity: BizEntity) {
        window.setBackgroundDrawable(ColorDrawable(if (entity == BizEntity.EXPLANADA) WINDOW_AUDITORIO else WINDOW_ARTA))
        if (entity == BizEntity.EXPLANADA) {
            enableEdgeToEdge(
                statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
                navigationBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            )
        } else {
            enableEdgeToEdge(
                statusBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                // En API 26 la barra de navegación no admite íconos oscuros: ahí va el velo por omisión.
                navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, NAV_DARK_SCRIM),
            )
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent, demoLaunch(intent))
    }

    private fun handle(intent: Intent?, demoLink: DeepLink? = null) {
        intent ?: return
        // Tocar un aviso lo marca leído; una conversación, además, las menciones que traía.
        val noticeIds = listOfNotNull(intent.getStringExtra(ArtaPushRenderer.EXTRA_NOTIFICATION_ID)) +
            intent.getStringArrayExtra(ArtaPushRenderer.EXTRA_NOTIFICATION_IDS).orEmpty()
        noticeIds.filter { it.isNotBlank() }.distinct().forEach { id ->
            lifecycleScope.launch { runCatching { ApiClient.api.notificationRead(id) } }
        }
        if (intent.hasExtra(ArtaPushRenderer.EXTRA_URL) || intent.hasExtra(ArtaPushRenderer.EXTRA_CHANNEL_ID)) {
            lifecycleScope.launch {
                delay(SWEEP_AFTER_TAP_MS)
                ArtaPushRenderer.sweepSummaries(this@MainActivity)
            }
        }
        val dismissId = intent.getIntExtra(ArtaPushRenderer.EXTRA_DISMISS_ID, 0)
        if (dismissId != 0) NotificationManagerCompat.from(this).cancel(dismissId)
        // Antes de navegar: un aviso del Auditorio se abre en el Auditorio (y uno de Arta, en Arta).
        BizEntity.of(intent.getStringExtra(ArtaPushRenderer.EXTRA_ENTITY))?.let { ActiveEntity.select(it) }
        val link = demoLink ?: DeepLink.from(
            channelId = intent.getStringExtra(ArtaPushRenderer.EXTRA_CHANNEL_ID),
            messageId = intent.getStringExtra(ArtaPushRenderer.EXTRA_MESSAGE_ID),
            url = intent.getStringExtra(ArtaPushRenderer.EXTRA_URL) ?: intent.data?.let(::fromUri),
            type = intent.getStringExtra(ArtaPushRenderer.EXTRA_TYPE),
            forceApprovals = intent.getStringExtra(ArtaPushRenderer.EXTRA_TARGET) == ArtaPushRenderer.TARGET_APPROVALS,
            parentId = intent.getStringExtra(ArtaPushRenderer.EXTRA_PARENT_ID),
        )
        // Un aviso sin liga (o con una de otro host) no se queda en nada: abre Avisos, como iOS.
        if (link != null) pendingLink.value = link else if (isFromNotice(intent)) pendingLink.value = DeepLink.Notices
    }

    /** Lo que ponen [ArtaPushRenderer] y sus acciones en el intent; el lanzador y el demo no traen nada de esto. */
    private fun isFromNotice(intent: Intent): Boolean = listOf(
        ArtaPushRenderer.EXTRA_URL,
        ArtaPushRenderer.EXTRA_CHANNEL_ID,
        ArtaPushRenderer.EXTRA_NOTIFICATION_ID,
        ArtaPushRenderer.EXTRA_NOTIFICATION_IDS,
        ArtaPushRenderer.EXTRA_TYPE,
        ArtaPushRenderer.EXTRA_ENTITY,
        ArtaPushRenderer.EXTRA_DISMISS_ID,
    ).any { intent.hasExtra(it) }

    /** `arta://chat?channel=…&msg=…` → `/chat?channel=…&msg=…` (mismo formato que las URLs del API). */
    private fun fromUri(uri: Uri): String? =
        if (uri.scheme == "arta") "/${uri.host.orEmpty()}${uri.path.orEmpty()}" + (uri.query?.let { "?$it" } ?: "") else null

    private fun requestNotificationPermission() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return
        askNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
}
