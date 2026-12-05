package com.artaproducciones.ops.ui.login

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ConfirmationNumber
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.R
import com.artaproducciones.ops.data.Session
import com.artaproducciones.ops.ui.cartelera.CarteleraScreen
import com.artaproducciones.ops.ui.common.LegalLinks
import com.artaproducciones.ops.ui.modules.BusyLabel
import com.artaproducciones.ops.ui.modules.rememberHaptics
import com.artaproducciones.ops.ui.theme.ArtaBlue
import com.artaproducciones.ops.ui.theme.ArtaCard
import com.artaproducciones.ops.ui.theme.ArtaColors
import com.artaproducciones.ops.ui.theme.ArtaType
import com.artaproducciones.ops.ui.theme.Button
import com.artaproducciones.ops.ui.theme.LocalArtaTokens
import com.artaproducciones.ops.ui.theme.InterTight
import com.artaproducciones.ops.ui.theme.OutlinedButton
import com.artaproducciones.ops.ui.theme.TextButton
import kotlinx.coroutines.launch
import java.util.Locale

/**
 * Entrada (sin sesión la app es ARTA, papel y tinta), igual que iOS: logotipo con «La experiencia
 * del Show», tarjeta con «Inicia sesión» y los campos rotulados, la acción principal en el acento
 * (apagada a propósito mientras falta algo), debajo «Explorar ARTA con datos de muestra» (modo demo,
 * sin cuenta) con el enlace a cómo contratarla, y el aviso de privacidad y los términos al pie.
 * Centrada en la pantalla; con el teclado arriba se encoge y se desplaza.
 */
@Composable
fun LoginScreen() {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val t = LocalArtaTokens.current
    val haptics = rememberHaptics()
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var challengeId by rememberSaveable { mutableStateOf<String?>(null) }
    var showPassword by rememberSaveable { mutableStateOf(false) }
    // Sin guardar: al girar el teléfono la petición se cancela y el botón se quedaba apagado para siempre.
    var busy by remember { mutableStateOf(false) }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var enteringDemo by remember { mutableStateOf(false) }
    var showCartelera by rememberSaveable { mutableStateOf(false) }

    if (showCartelera) {
        BackHandler { showCartelera = false }
        CarteleraScreen(onBack = { showCartelera = false })
        return
    }

    fun apply(result: Session.LoginResult) {
        busy = false
        when (result) {
            Session.LoginResult.Success -> haptics.confirm()
            is Session.LoginResult.NeedsCode -> {
                challengeId = result.challengeId
                error = null
            }
            Session.LoginResult.NeedsEnrollment -> {
                haptics.reject()
                error = "Tu organización pide verificación en dos pasos. Actívala primero en el panel web y vuelve a entrar."
            }
            is Session.LoginResult.Error -> {
                haptics.reject()
                error = result.message
            }
        }
    }

    fun submit() {
        if (busy) return
        // El botón siempre se ve activo (revisión 05-12: gris parecía muerto); aquí se dice qué falta.
        if (challengeId == null && (email.isBlank() || password.length < 4)) {
            error = if (email.isBlank()) "Escribe tu correo." else "Escribe tu contraseña."
            return
        }
        if (challengeId != null && code.length < 6) {
            error = "Escribe el código de 6 dígitos."
            return
        }
        error = null
        busy = true
        val challenge = challengeId
        scope.launch {
            apply(if (challenge == null) Session.login(email, password) else Session.verifyCode(challenge, code))
        }
    }

    val ready = if (challengeId == null) email.isNotBlank() && password.length >= 4 else code.length >= 6

    // Ronda 5 (revisión de capturas reales): borde a borde con los insets reales (`safeDrawing` = barras del sistema, recorte de
    // pantalla y teclado) aplicados al contenido, no un recorte. Todo cabe sin desplazar en un teléfono de 1080×2400: logo más
    // chico según la altura, campos con su etiqueta adentro, pie con objetivos de 48 dp. Si el teclado sube, se desplaza.
    BoxWithConstraints(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing)) {
        val screen = maxHeight
        val compact = screen < 700.dp
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .heightIn(min = screen)
                .padding(horizontal = 24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            // R7 (defecto 20): el bloque legal ya no se despega 95 dp del último enlace; todo el contenido se centra en la altura.
            verticalArrangement = Arrangement.Center,
        ) {
            Column(
                Modifier.widthIn(max = 440.dp).fillMaxWidth().padding(top = if (compact) 8.dp else 20.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                LogoWindow(Modifier.widthIn(max = if (compact) 150.dp else 190.dp).fillMaxWidth())
                Spacer(Modifier.height(10.dp))
                Text(
                    "La experiencia del Show.",
                    style = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.Medium, fontSize = 18.sp, lineHeight = 24.sp),
                    color = ArtaColors.Muted,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(if (compact) 14.dp else 22.dp))

                ArtaCard(contentPadding = PaddingValues(horizontal = 20.dp, vertical = 18.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    if (challengeId == null) {
                        Heading("Entra a tu cuenta", "Con la misma cuenta del panel web.")
                        // Campos de Material 3 con su etiqueta flotante adentro (ya no un rótulo aparte encima).
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it; error = null },
                            label = { Text("Correo") },
                            placeholder = { Text("nombre@empresa.com") },
                            singleLine = true,
                            colors = fieldColors(),
                            keyboardOptions = KeyboardOptions(
                                capitalization = KeyboardCapitalization.None,
                                autoCorrectEnabled = false,
                                keyboardType = KeyboardType.Email,
                                imeAction = ImeAction.Next,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it; error = null },
                            label = { Text("Contraseña") },
                            singleLine = true,
                            colors = fieldColors(),
                            visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                IconButton(onClick = { showPassword = !showPassword }) {
                                    Icon(
                                        if (showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                        if (showPassword) "Ocultar contraseña" else "Mostrar contraseña",
                                        tint = ArtaColors.Muted,
                                    )
                                }
                            },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { if (ready) submit() }),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        Heading("Verificación en dos pasos", "Escribe el código de 6 dígitos de tu app de autenticación.")
                        OutlinedTextField(
                            value = code,
                            onValueChange = { v -> code = v.filter { it.isDigit() }.take(8); error = null },
                            label = { Text("Código") },
                            placeholder = { Text("000000") },
                            singleLine = true,
                            colors = fieldColors(),
                            textStyle = MaterialTheme.typography.titleLarge.copy(letterSpacing = 4.sp, textAlign = TextAlign.Center),
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
                            keyboardActions = KeyboardActions(onDone = { if (ready) submit() }),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    AnimatedVisibility(error != null) {
                        Row(verticalAlignment = Alignment.Top) {
                            Icon(Icons.Outlined.ErrorOutline, contentDescription = null, tint = ArtaColors.Danger, modifier = Modifier.padding(top = 1.dp).size(16.dp))
                            Spacer(Modifier.size(6.dp))
                            Text(error.orEmpty(), color = ArtaColors.Danger, style = MaterialTheme.typography.bodySmall)
                        }
                    }

                    // Jerarquía clara: «Entrar» es el único botón lleno; lo demás va tonal.
                    Button(
                        onClick = { submit() },
                        enabled = !busy,
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                    ) {
                        BusyLabel(busy, if (challengeId == null) "Entrar" else "Verificar")
                    }

                    if (challengeId == null) {
                        var forgot by remember { mutableStateOf(false) }
                        LinkText("¿Olvidaste tu contraseña?", Modifier.align(Alignment.CenterHorizontally)) { forgot = true }
                        if (forgot) {
                            AlertDialog(
                                onDismissRequest = { forgot = false },
                                confirmButton = { TextButton(onClick = { forgot = false }) { Text("Entendido") } },
                                title = { Text("¿Olvidaste tu contraseña?") },
                                text = { Text("Las cuentas de ARTA las da de alta dirección. Pídele a quien administra tu equipo que te la restablezca desde Usuarios.") },
                                containerColor = ArtaColors.BgElev,
                            )
                        }
                    }

                    if (challengeId != null) {
                        LinkText("Usar otra cuenta", Modifier.align(Alignment.CenterHorizontally)) {
                            challengeId = null
                            code = ""
                            error = null
                        }
                    }
                }

                Spacer(Modifier.height(if (compact) 10.dp else 16.dp))
                // R6 (defecto 18): botones con borde de 3:1 (el tonal `E8E8ED` sobre `F5F5F7` daba 1.12:1 y no se veía como botón).
                OutlinedButton(
                    onClick = { showCartelera = true },
                    border = BorderStroke(1.dp, LocalArtaTokens.current.lineStrong),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) {
                    Icon(Icons.Outlined.ConfirmationNumber, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Ver la cartelera")
                }
                Spacer(Modifier.height(8.dp))
                DemoEntry(
                    enabled = !busy && !enteringDemo,
                    entering = enteringDemo,
                    onExplore = {
                        if (!enteringDemo) {
                            error = null
                            enteringDemo = true
                            scope.launch {
                                Session.enterDemo()
                                enteringDemo = false
                            }
                        }
                    },
                    onContract = { LegalLinks.open(context, LegalLinks.CONTRACT) },
                )
            }

            // Play pide que el aviso de privacidad se pueda leer antes de entrar: mismo estilo de enlace que el resto y
            // objetivo de 48 dp, dentro del área segura (por encima de la barra de gestos).
            Row(
                Modifier.padding(top = 24.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
            ) {
                LinkText("Aviso de privacidad", small = true) { LegalLinks.open(context, LegalLinks.PRIVACY) }
                Text("·", color = ArtaColors.Muted, style = MaterialTheme.typography.bodyMedium)
                LinkText("Términos", small = true) { LegalLinks.open(context, LegalLinks.TERMS) }
            }
        }
    }
}

/** El logo es una ventana al show, como en el sitio: el concierto se mueve lento dentro de las letras. */
@Composable
private fun LogoWindow(modifier: Modifier = Modifier) {
    val mask = ImageBitmap.imageResource(R.drawable.arta_wordmark_grande)
    val zoom by rememberInfiniteTransition(label = "portada").animateFloat(
        initialValue = 1.08f,
        targetValue = 1.28f,
        animationSpec = infiniteRepeatable(tween(16_000, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "acercamiento",
    )
    Box(
        modifier
            .aspectRatio(1200f / 466f)
            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
            .drawWithContent {
                drawContent()
                drawImage(mask, dstSize = IntSize(size.width.toInt(), size.height.toInt()), blendMode = BlendMode.DstIn)
            }
            .semantics { contentDescription = "ARTA" },
    ) {
        Image(
            painter = painterResource(R.drawable.portada_concierto),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize().graphicsLayer {
                scaleX = zoom
                scaleY = zoom
            },
        )
    }
}

/**
 * Para quien aún no tiene cuenta (y para la revisión de las tiendas): la app entera con datos
 * ficticios, sin cuenta ni conexión (`Session.enterDemo`). Debajo, cómo contratarla.
 */
@Composable
private fun DemoEntry(enabled: Boolean, entering: Boolean, onExplore: () -> Unit, onContract: () -> Unit) {
    Column(
        Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        // Hasta dos renglones: en un teléfono angosto el texto no cabe en uno y no debe cortarse.
        OutlinedButton(
            onClick = onExplore,
            enabled = enabled,
            border = BorderStroke(1.dp, LocalArtaTokens.current.lineStrong),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        ) {
            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            BusyLabel(entering, "Explorar ARTA con datos de muestra", maxLines = 2)
        }
        // Leyenda a 7:1 (color secundario), no el gris terciario que rozaba 4.5.
        Text(
            "Sin cuenta ni conexión. Todo con datos de muestra.",
            color = ArtaColors.Muted,
            style = MaterialTheme.typography.bodySmall,
            textAlign = TextAlign.Center,
            // 12 dp bajo el botón (R6: el ritmo de la entrada es de 16 dp y este aviso va pegado a su botón).
            modifier = Modifier.padding(top = 10.dp),
        )
        // R7 (defecto 20): la pregunta en una línea y el enlace aparte; antes «contratarlo» quedaba solo en el segundo renglón.
        Text(
            "¿Tu organización aún no usa ARTA?",
            color = ArtaColors.Muted,
            style = MaterialTheme.typography.bodyMedium,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 8.dp),
        )
        LinkText("Conocer planes", onClick = onContract)
    }
}

@Composable
private fun Heading(title: String, detail: String) {
    Column(Modifier.padding(bottom = 4.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            title,
            style = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.Medium, fontSize = 22.sp, lineHeight = 28.sp),
            color = ArtaColors.Text,
            modifier = Modifier.semantics { heading() },
        )
        Text(detail, style = MaterialTheme.typography.bodyMedium, color = ArtaColors.Muted)
    }
}

/** Campo de Material 3: superficie suave, borde de 3:1 y, con el foco, el azul del sistema. */
@Composable
private fun fieldColors() = LocalArtaTokens.current.let { t ->
    OutlinedTextFieldDefaults.colors(
        focusedBorderColor = t.accent,
        unfocusedBorderColor = t.lineStrong,
        focusedLabelColor = t.accent,
        unfocusedLabelColor = t.secondary,
        focusedContainerColor = t.surfaceSoft,
        unfocusedContainerColor = t.surfaceSoft,
        cursorColor = t.accent,
        focusedPlaceholderColor = t.secondary,
        unfocusedPlaceholderColor = t.secondary,
    )
}

/**
 * El único estilo de enlace de la entrada (R6, defecto 18): `TextButton` de Material 3, sin subrayado (M3 no subraya), azul
 * `#0B57D0` (6.4:1 sobre el papel) y objetivo de 48 dp. «¿Olvidaste tu contraseña?», cómo contratarlo, «Usar otra cuenta»,
 * privacidad y términos lo comparten; lo legal va en `labelMedium` ([small]).
 */
@Composable
private fun LinkText(text: String, modifier: Modifier = Modifier, small: Boolean = false, onClick: () -> Unit) {
    TextButton(onClick = onClick, modifier = modifier.heightIn(min = 48.dp), contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp)) {
        Text(
            text,
            color = if (LocalArtaTokens.current.isDark) LocalArtaTokens.current.accent else ArtaBlue,
            style = if (small) MaterialTheme.typography.labelMedium else MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.Medium,
            textAlign = TextAlign.Center,
        )
    }
}
