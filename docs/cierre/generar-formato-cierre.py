import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule

out = sys.argv[1]
wb = Workbook()
MORADO = "5B2A86"; GRIS = "F2F2F4"; AMAR = "FFF7D6"; BORDE = "D0D0D6"
thin = Side(style="thin", color=BORDE)
B = Border(left=thin, right=thin, top=thin, bottom=thin)
H1 = Font(name="Calibri", size=16, bold=True, color=MORADO)
H2 = Font(name="Calibri", size=12, bold=True, color="FFFFFF")
HF = PatternFill("solid", fgColor=MORADO)
INF = PatternFill("solid", fgColor=AMAR)
TOT = PatternFill("solid", fgColor=GRIS)
BOLD = Font(bold=True)
MXN = '"$"#,##0.00'; PCT = '0.0%'; INT = '#,##0'

def sec(ws, r, text, cols=8):
    ws.cell(r, 1, text).font = H2
    for c in range(1, cols + 1):
        ws.cell(r, c).fill = HF
    return r + 1

def hdr(ws, r, labels):
    for i, l in enumerate(labels, 1):
        c = ws.cell(r, i, l); c.font = BOLD; c.fill = TOT; c.border = B
        c.alignment = Alignment(wrap_text=True, vertical="center")
    return r + 1

def inp(c, fmt=None):
    c.fill = INF; c.border = B
    if fmt: c.number_format = fmt

ws = wb.active; ws.title = "Cierre del evento"
for col, w in zip("ABCDEFGH", [30, 22, 16, 16, 16, 16, 18, 18]):
    ws.column_dimensions[col].width = w
ws["A1"] = "ARTA Producciones · Cierre del evento"; ws["A1"].font = H1
ws["A2"] = "Celdas amarillas: se capturan. Lo demás se calcula. Montos en MXN con IVA incluido salvo donde se indica."
ws["A2"].font = Font(italic=True, color="666666")

r = sec(ws, 4, "1. Datos generales")
gen = ["Evento", "Artista", "Promotor / socio local", "Ciudad", "Recinto", "Fecha (dd/mm/aaaa)", "Funciones y horarios",
       "Boletera", "Estatus (Realizado / Cancelado / Pospuesto)", "Elaboró el cierre", "Fecha del cierre"]
gref = {}
for g in gen:
    ws.cell(r, 1, g).border = B
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=5)
    inp(ws.cell(r, 2)); gref[g] = r; r += 1
dv = DataValidation(type="list", formula1='"Realizado,Cancelado,Pospuesto,Por realizar"', allow_blank=True)
ws.add_data_validation(dv); dv.add(ws.cell(gref["Estatus (Realizado / Cancelado / Pospuesto)"], 2))
ws.cell(gref["Fecha (dd/mm/aaaa)"], 2).number_format = "dd/mm/yyyy"
ws.cell(gref["Fecha del cierre"], 2).number_format = "dd/mm/yyyy"

r += 1
r = sec(ws, r, "2. Taquilla por función y zona (corte de la boletera)")
r = hdr(ws, r, ["Función / zona", "Precio al público", "Aforo (lugares)", "Vendidos", "Cortesías", "Venta bruta", "Ocupación", "Notas"])
t0 = r
for i in range(10):
    inp(ws.cell(r, 1)); inp(ws.cell(r, 2), MXN); inp(ws.cell(r, 3), INT); inp(ws.cell(r, 4), INT); inp(ws.cell(r, 5), INT)
    ws.cell(r, 6, f"=B{r}*D{r}").number_format = MXN
    ws.cell(r, 7, f'=IF(C{r}>0,(D{r}+E{r})/C{r},"")').number_format = PCT
    inp(ws.cell(r, 8))
    for c in (6, 7): ws.cell(r, c).border = B
    r += 1
t1 = r - 1
ws.cell(r, 1, "Total taquilla").font = BOLD
for c, f, fmt in [(3, f"=SUM(C{t0}:C{t1})", INT), (4, f"=SUM(D{t0}:D{t1})", INT), (5, f"=SUM(E{t0}:E{t1})", INT),
                  (6, f"=SUM(F{t0}:F{t1})", MXN), (7, f'=IF(C{r}>0,(D{r}+E{r})/C{r},"")', PCT)]:
    x = ws.cell(r, c, f); x.number_format = fmt; x.font = BOLD; x.fill = TOT; x.border = B
TOTAL_T = r; r += 2

r = sec(ws, r, "3. Deducciones sobre la venta (tasas según contrato y municipio)")
r = hdr(ws, r, ["Concepto", "Tasa", "Base", "Monto", "", "", "", "Notas"])
ded = [("IVA incluido en el boleto (16 %)", 0.16, "iva"),
       ("Comisión de la boletera", None, "base"),
       ("Terminal bancaria / pagos en línea", None, "base"),
       ("Impuesto municipal sobre espectáculos", None, "sin_iva"),
       ("Derechos de autor (SACM u otra)", None, "sin_iva"),
       ("Otras deducciones del contrato", None, "monto")]
d0 = r
for name, tasa, kind in ded:
    ws.cell(r, 1, name).border = B
    if kind == "iva":
        ws.cell(r, 2, tasa).number_format = PCT
        ws.cell(r, 3, f"=F{TOTAL_T}").number_format = MXN
        ws.cell(r, 4, f"=C{r}-C{r}/(1+B{r})").number_format = MXN
    elif kind == "monto":
        ws.cell(r, 2, "—"); ws.cell(r, 3, "—"); inp(ws.cell(r, 4), MXN)
    else:
        inp(ws.cell(r, 2), PCT)
        ws.cell(r, 3, f"=F{TOTAL_T}" if kind == "base" else f"=F{TOTAL_T}/(1+$B${d0})").number_format = MXN
        ws.cell(r, 4, f"=B{r}*C{r}").number_format = MXN
    for c in (2, 3, 4): ws.cell(r, c).border = B
    inp(ws.cell(r, 8)); r += 1
d1 = r - 1
ws.cell(r, 1, "Total deducciones").font = BOLD
x = ws.cell(r, 4, f"=SUM(D{d0}:D{d1})"); x.number_format = MXN; x.font = BOLD; x.fill = TOT; x.border = B
TOTAL_D = r; r += 1
ws.cell(r, 1, "VENTA NETA DEL EVENTO").font = BOLD
x = ws.cell(r, 4, f"=F{TOTAL_T}-D{TOTAL_D}"); x.number_format = MXN; x.font = BOLD; x.fill = TOT; x.border = B
NETA = r; r += 2

r = sec(ws, r, "4. Gastos del evento (órdenes de compra autorizadas o pagadas; los adendums van en la sección 5)")
r = hdr(ws, r, ["Rubro", "Proveedor", "Núm. de OC", "Presupuesto", "Real", "Diferencia", "Pagado por", "Notas"])
rubros = ["Artista: honorarios / garantía", "Rider técnico (audio, iluminación, backline)", "Escenario y producción",
          "Renta del recinto", "Campaña publicitaria", "Hospedaje", "Transporte y vuelos", "Catering y camerinos",
          "Seguridad, staff y limpieza", "Permisos, protección civil y seguros", "Pendones e impresos", "Otros"]
g0 = r
pv = DataValidation(type="list", formula1='"ARTA,Socio,Boletera (adendum)"', allow_blank=True); ws.add_data_validation(pv)
for rb in rubros:
    ws.cell(r, 1, rb).border = B
    inp(ws.cell(r, 2)); inp(ws.cell(r, 3)); inp(ws.cell(r, 4), MXN); inp(ws.cell(r, 5), MXN)
    ws.cell(r, 6, f"=E{r}-D{r}").number_format = MXN; ws.cell(r, 6).border = B
    inp(ws.cell(r, 7)); pv.add(ws.cell(r, 7)); inp(ws.cell(r, 8)); r += 1
g1 = r - 1
ws.cell(r, 1, "Total gastos").font = BOLD
for c in (4, 5, 6):
    L = "DEF"[c - 4]
    x = ws.cell(r, c, f"=SUM({L}{g0}:{L}{g1})"); x.number_format = MXN; x.font = BOLD; x.fill = TOT; x.border = B
TOTAL_G = r; r += 1
ws.conditional_formatting.add(f"F{g0}:F{g1}", CellIsRule(operator="greaterThan", formula=["0"], font=Font(color="B42318")))
r += 1

r = sec(ws, r, "5. Adendums: lo que se pidió a la boletera pagar a terceros")
r = hdr(ws, r, ["A quién se le paga", "Concepto", "Cuenta / CLABE", "Monto", "Fecha de la carta", "¿Pagado?", "Folio de OC", "Notas"])
a0 = r
sv = DataValidation(type="list", formula1='"Sí,No"', allow_blank=True); ws.add_data_validation(sv)
for i in range(8):
    inp(ws.cell(r, 1)); inp(ws.cell(r, 2)); inp(ws.cell(r, 3)); inp(ws.cell(r, 4), MXN); inp(ws.cell(r, 5), "dd/mm/yyyy")
    inp(ws.cell(r, 6)); sv.add(ws.cell(r, 6)); inp(ws.cell(r, 7)); inp(ws.cell(r, 8)); r += 1
a1 = r - 1
ws.cell(r, 1, "Total adendums").font = BOLD
x = ws.cell(r, 4, f"=SUM(D{a0}:D{a1})"); x.number_format = MXN; x.font = BOLD; x.fill = TOT; x.border = B
TOTAL_A = r; r += 2

r = sec(ws, r, "6. Liquidación con la boletera")
liq = [("Venta neta del evento", f"=D{NETA}"),
       ("(−) Adendums que pagó la boletera", f"=-D{TOTAL_A}"),
       ("(−) Anticipos que ya entregó la boletera", None),
       ("(−) Otros cargos de la boletera", None),
       ("SALDO QUE LA BOLETERA LIQUIDA A ARTA", "SUM")]
l0 = r
for name, f in liq:
    ws.cell(r, 1, name).border = B
    c = ws.cell(r, 4)
    if f == "SUM":
        c.value = f"=SUM(D{l0}:D{r-1})"; c.font = BOLD; c.fill = TOT; ws.cell(r, 1).font = BOLD
    elif f: c.value = f
    else:
        inp(c); c.value = None
    c.number_format = MXN; c.border = B; r += 1
SALDO = r - 1
r += 1

r = sec(ws, r, "7. Resultado del evento")
res = [("Venta neta", f"=D{NETA}"),
       ("(−) Gastos pagados por ARTA y socios", f'=E{TOTAL_G}'),
       ("(−) Adendums (pagados por la boletera con la venta)", f"=D{TOTAL_A}"),
       ("Inversión total del evento", f"=D{r+1}+D{r+2}"),
       ("RESULTADO (utilidad o pérdida)", f"=D{r}-D{r+3}"),
       ("Margen sobre la inversión", f'=IF(D{r+3}>0,D{r+4}/D{r+3},"")')]
r0 = r
for name, f in res:
    ws.cell(r, 1, name).border = B
    c = ws.cell(r, 4, f); c.border = B
    c.number_format = PCT if "Margen" in name else MXN
    if name.startswith("RESULTADO") or name.startswith("Inversión"):
        c.font = BOLD; c.fill = TOT; ws.cell(r, 1).font = BOLD
    r += 1
INV = r0 + 3; RES = r0 + 4; MARG = r0 + 5
ws.conditional_formatting.add(f"D{RES}", CellIsRule(operator="lessThan", formula=["0"], font=Font(bold=True, color="B42318")))
ws.conditional_formatting.add(f"D{RES}", CellIsRule(operator="greaterThanOrEqual", formula=["0"], font=Font(bold=True, color="067647")))
r += 1

r = sec(ws, r, "8. Reparto entre socios")
r = hdr(ws, r, ["Socio", "Porcentaje", "", "Le corresponde", "Ya recibió", "Saldo", "", "Notas"])
s0 = r
for i in range(5):
    inp(ws.cell(r, 1)); inp(ws.cell(r, 2), PCT)
    ws.cell(r, 4, f"=IF(B{r}=\"\",\"\",$D${RES}*B{r})").number_format = MXN
    inp(ws.cell(r, 5), MXN)
    ws.cell(r, 6, f'=IF(D{r}="","",D{r}-E{r})').number_format = MXN
    for c in (4, 6): ws.cell(r, c).border = B
    inp(ws.cell(r, 8)); r += 1
s1 = r - 1
ws.cell(r, 1, "Suma de porcentajes (debe dar 100 %)").font = BOLD
x = ws.cell(r, 2, f"=SUM(B{s0}:B{s1})"); x.number_format = PCT; x.font = BOLD; x.border = B
ws.conditional_formatting.add(f"B{r}", CellIsRule(operator="notEqual", formula=["1"], fill=PatternFill("solid", fgColor="FEE4E2")))
r += 2

r = sec(ws, r, "9. Indicadores")
ind = [("Ocupación (vendidos + cortesías / aforo)", f"=G{TOTAL_T}", PCT),
       ("Boleto promedio (venta bruta / vendidos)", f'=IF(D{TOTAL_T}>0,F{TOTAL_T}/D{TOTAL_T},"")', MXN),
       ("Costo por asistente (inversión / vendidos + cortesías)", f'=IF((D{TOTAL_T}+E{TOTAL_T})>0,D{INV}/(D{TOTAL_T}+E{TOTAL_T}),"")', MXN),
       ("Punto de equilibrio (boletos a vender)", f'=IF(AND(D{TOTAL_T}>0,D{NETA}>0),ROUNDUP(D{INV}/(D{NETA}/D{TOTAL_T}),0),"")', INT),
       ("Nivel del evento (criterio ARTA, por resultado)", f'=IF(D{INV}="","",IF(D{MARG}>=0.1,"Alta",IF(D{MARG}<=-0.1,"Baja","Media")))', None)]
for name, f, fmt in ind:
    ws.cell(r, 1, name).border = B
    c = ws.cell(r, 4, f); c.border = B
    if fmt: c.number_format = fmt
    r += 1
NIVEL = r - 1
r += 1

r = sec(ws, r, "10. Revisión y firmas")
r = hdr(ws, r, ["Paso", "Nombre", "", "Fecha", "Firma", "", "", "Notas"])
for paso in ["Elaboró (producción)", "Revisó pagos (Compras · JP)", "Autorizó (Dirección · Arturo)", "Conformidad de la boletera"]:
    ws.cell(r, 1, paso).border = B
    inp(ws.cell(r, 2)); inp(ws.cell(r, 4), "dd/mm/yyyy"); inp(ws.cell(r, 5)); inp(ws.cell(r, 8))
    ws.row_dimensions[r].height = 26; r += 1
ws.freeze_panes = "A4"
ws.print_title_rows = "1:2"
ws.page_setup.orientation = "landscape"; ws.page_setup.fitToWidth = 1; ws.page_setup.fitToHeight = 0
ws.sheet_properties.pageSetUpPr.fitToPage = True

# Concentrado anual
c2 = wb.create_sheet("Concentrado anual")
cols = ["Ciudad", "Recinto", "Fecha", "Evento", "Estatus", "Nivel de asistencia", "Aforo", "Asistentes", "Ocupación",
        "Venta neta", "Inversión", "Adendums", "Resultado", "Margen"]
widths = [14, 22, 12, 28, 13, 14, 10, 11, 11, 15, 15, 14, 15, 10]
c2["A1"] = "Concentrado anual de eventos"; c2["A1"].font = H1
c2["A2"] = "Una fila por evento (o por función). La fila 4 se llena sola desde la hoja «Cierre del evento»; para el resto, copia sus valores."
c2["A2"].font = Font(italic=True, color="666666")
for i, (n, w) in enumerate(zip(cols, widths), 1):
    x = c2.cell(3, i, n); x.font = H2; x.fill = HF; x.alignment = Alignment(wrap_text=True)
    c2.column_dimensions[x.column_letter].width = w
S = "'Cierre del evento'!"
def lk(k): return f'=IF({S}B{gref[k]}="","",{S}B{gref[k]})'
link = [lk('Ciudad'), lk('Recinto'), lk('Fecha (dd/mm/aaaa)'), lk('Evento'), lk('Estatus (Realizado / Cancelado / Pospuesto)'), f"={S}D{NIVEL}", f"={S}C{TOTAL_T}",
        f"={S}D{TOTAL_T}+{S}E{TOTAL_T}", f"={S}G{TOTAL_T}", f"={S}D{NETA}", f"={S}D{INV}", f"={S}D{TOTAL_A}", f"={S}D{RES}", f"={S}D{MARG}"]
fmts = [None, None, "dd/mm/yyyy", None, None, None, INT, INT, PCT, MXN, MXN, MXN, MXN, PCT]
for row in range(4, 84):
    for i, fm in enumerate(fmts, 1):
        x = c2.cell(row, i, link[i - 1] if row == 4 else None); x.border = B
        if fm: x.number_format = fm
        if row > 4: x.fill = INF
tot = 84
c2.cell(tot, 1, "Totales del año").font = BOLD
for i in (7, 8, 10, 11, 12, 13):
    L = c2.cell(3, i).column_letter
    x = c2.cell(tot, i, f"=SUM({L}4:{L}83)"); x.font = BOLD; x.fill = TOT; x.number_format = fmts[i - 1]
c2.cell(tot + 1, 1, "Eventos por estatus").font = BOLD
for k, est in enumerate(["Realizado", "Cancelado", "Pospuesto", "Por realizar"]):
    c2.cell(tot + 2 + k, 1, est); c2.cell(tot + 2 + k, 2, f'=COUNTIF(E4:E83,"{est}")')
c2.freeze_panes = "A4"; c2.auto_filter.ref = "A3:N83"

# Criterios
c3 = wb.create_sheet("Cómo se llena")
c3.column_dimensions["A"].width = 120
lines = [
 ("Cómo se llena el cierre (propuesta para revisar con Arturo)", H1),
 ("Cuándo: a más tardar 72 horas después de la última función, con el corte final de la boletera en la mano.", None),
 ("", None),
 ("Lo que se junta antes de llenarlo", BOLD),
 ("• Corte de taquilla de la boletera por función y zona (vendidos, cortesías, precio) y su estado de liquidación.", None),
 ("• Órdenes de compra autorizadas o pagadas del evento (la plataforma ya las suma); facturas o comprobantes de cada una.", None),
 ("• Cartas de adendum enviadas a la boletera y su comprobante de pago.", None),
 ("• Contrato con el artista y con los socios (porcentajes) y, si aplica, con el recinto.", None),
 ("", None),
 ("Reglas", BOLD),
 ("• Venta bruta: precio al público × boletos vendidos. Las cortesías cuentan para la ocupación, no para la venta.", None),
 ("• El cargo por servicio que cobra la boletera al público no es venta del evento; solo se anota si el contrato dice otra cosa.", None),
 ("• Deducciones: el IVA va incluido en el precio; comisión de boletera, terminal, impuesto municipal y derechos de autor según contrato.", None),
 ("• Gastos: solo órdenes de compra Autorizadas o Pagadas. Las «No autorizadas» y canceladas no cuentan.", None),
 ("• Adendums: lo que la boletera pagó a terceros con la venta. Suma como inversión y se descuenta de lo que la boletera liquida a ARTA.", None),
 ("• Resultado = venta neta − gastos − adendums. El reparto entre socios se hace sobre el resultado y los porcentajes deben sumar 100 %.", None),
 ("• Nivel de asistencia (criterio ARTA, minuta 09-12-2026: por resultado económico, no solo por personas): Alta si el margen sobre la", None),
 ("  inversión es de 10 % o más; Baja si se pierde 10 % o más; Media en medio. El umbral se ajusta con Arturo.", None),
 ("• Estatus: Realizado, Cancelado, Pospuesto o Por realizar. Un evento cancelado se cierra igual, con lo gastado y lo devuelto.", None),
 ("", None),
 ("Revisión", BOLD),
 ("• Producción lo llena → Compras (JP) revisa que cada gasto tenga su OC y su pago → Dirección (Arturo) autoriza → la boletera firma conformidad.", None),
 ("• Al autorizarse, la fila del evento pasa al «Concentrado anual».", None),
 ("", None),
 ("En la plataforma", BOLD),
 ("• La sección de cierre ya toma solas la inversión (OC) y los adendums; este formato agrega taquilla por zona, deducciones, liquidación,", None),
 ("  reparto entre socios e indicadores. Cuando Arturo lo apruebe, se pasan esos campos a la plataforma y la IA lo llena con preguntas.", None),
]
for i, (t, f) in enumerate(lines, 1):
    c3.cell(i, 1, t)
    if f: c3.cell(i, 1).font = f
wb.save(out); print("ok", out)
