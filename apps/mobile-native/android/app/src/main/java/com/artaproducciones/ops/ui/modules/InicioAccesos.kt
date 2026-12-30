package com.artaproducciones.ops.ui.modules

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.artaproducciones.ops.R
import com.artaproducciones.ops.ui.theme.FlatCard
import com.artaproducciones.ops.ui.theme.LocalArtaTokens

/**
 * Minuta 09-12-2026: el Inicio solo lleva tres accesos con el logo de ARTA (Crear evento, Eventos
 * actuales, Eventos pasados), igual que la web y el iPhone. Sin pendientes, tableros ni atajos.
 */
@Composable
fun InicioAccesos(canCreate: Boolean, nav: ModuleNav, canSeeMoney: Boolean = false) {
    Column(
        Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (canCreate) {
            AccesoCard("Crear evento", "Da de alta un evento nuevo") { nav.openWeb("/events/new", "Crear evento") }
        }
        AccesoCard("Eventos actuales", "Los que vienen, con su arte") { nav.openWeb("/events?scope=active", "Eventos actuales") }
        // 30-12-2026: contabilidad y los dos directores entran a Administración sin pasar por un evento.
        if (canSeeMoney) AccesoCard("Administración", "El dinero de todos los eventos") { nav.openWeb("/administracion", "Administración") }
        AccesoCard("Eventos pasados", "Los que ya ocurrieron") { nav.openWeb("/events?scope=past", "Eventos pasados") }
    }
}

@Composable
private fun AccesoCard(title: String, subtitle: String, onClick: () -> Unit) {
    val t = LocalArtaTokens.current
    FlatCard(onClick = onClick) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 22.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(
                painter = painterResource(R.drawable.arta_wordmark),
                contentDescription = null,
                colorFilter = ColorFilter.tint(t.accent),
                modifier = Modifier.height(22.dp),
            )
            Spacer(Modifier.width(16.dp))
            Column(Modifier.weight(1f)) {
                Text(title, style = TextStyle(fontSize = 18.sp, fontWeight = FontWeight.SemiBold), color = t.text)
                Spacer(Modifier.height(2.dp))
                Text(subtitle, style = TextStyle(fontSize = 14.sp), color = t.secondary)
            }
            Text("›", style = TextStyle(fontSize = 22.sp), color = t.tertiary)
        }
    }
}
