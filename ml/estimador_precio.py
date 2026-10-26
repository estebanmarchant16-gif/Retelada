# %% [markdown]
# # Retelada — Estimador de valor del lote (núcleo 4)
#
# **Qué predice:** el precio de **compra** por kilo de un lote o fardo de textiles de segunda mano
# (lo que paga un revendedor al por mayor), no el precio de reventa.
#
# **Para qué:** al publicar, el vendedor (el lado sin referencia de precio) recibe un **precio sugerido por kg
# y un rango**. Si el modelo tiene poca evidencia para ese tipo de lote, lo dice y muestra un rango más amplio.
#
# **Decisiones de ingeniería**
# 1. Objetivo en escala logarítmica: `log(precio_kg)`. Los precios son positivos y asimétricos, y el error
#    pasa a ser relativo (equivocarse en $500 importa más en un lote de $1.000/kg que en uno de $8.000/kg).
# 2. Modelo base: **regresión lineal regularizada (Ridge)**. Con ~130 registros, un modelo simple e
#    interpretable generaliza mejor que uno complejo, y sus coeficientes se pueden evaluar dentro de la base de
#    datos sin servidor extra.
# 3. Variables: formato, tipo de textil, calidad, temporada, si es de marca y `log(peso)`.
# 4. Validación: **dejando una fuente fuera** (GroupKFold por importadora). Así medimos si el modelo sirve para
#    precios de un vendedor que no vio, que es el caso real. Se compara contra una **línea base** (mediana por
#    tipo y calidad): el modelo solo se justifica si le gana.
# 5. Rango: **predicción conformal** con los residuos fuera de muestra (cuantil 80 %).
# 6. Confianza: según cuántos ejemplos de ese tipo y calidad hubo al entrenar (umbral mínimo `N_MIN`).
#
# **Cómo usarlo:** sube el CSV de precios de referencia (el de la carpeta `ml/` o el exportado desde la tabla
# `precio_referencia` de Supabase), ejecuta todo (*Entorno de ejecución → Ejecutar todas*) y copia el SQL del
# final en el SQL Editor de Supabase.

# %%
import json
from datetime import date

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupKFold, RepeatedKFold

RUTA_CSV = 'precios_referencia_v1.csv'
VERSION = f'v1-{date.today().isoformat()}'
N_MIN = 3            # ejemplos mínimos de un tipo+calidad para confianza "media"
N_ALTA = 10          # ejemplos para confianza "alta"
COBERTURA = 0.80     # el rango debe contener el precio real ~80 % de las veces
PESO_FUENTE = {'compra': 1.0, 'pedido': 0.6, 'transaccion': 1.5}   # transacciones propias pesan más

try:  # En Colab: pide subir el archivo
    from google.colab import files  # type: ignore
    subido = files.upload()
    RUTA_CSV = next(iter(subido))
except ImportError:
    pass

datos = pd.read_csv(RUTA_CSV)
print(f'{len(datos)} registros leídos')

# %% [markdown]
# ## 1. Limpieza
# Se usan solo precios de **compra** (o pedidos y transacciones propias, con su peso). Los precios de reventa
# quedan fuera del objetivo: sirven como techo, no como lo que hay que predecir.

# %%
CATEGORIAS = {
    'formato': ['fardo', 'por_kilo', 'clasificado'],
    'tipo_textil': ['ropa_adulto', 'ropa_infantil', 'mezclilla', 'retazos', 'blancos_hogar', 'mixto'],
    'calidad': ['crema', 'primera', 'segunda'],
    'temporada': ['verano', 'invierno', 'todo_el_anio'],
}

d = datos.copy()
d['incluir'] = d['incluir'].astype(str).str.lower().isin(['true', 't', '1'])
d['es_marca'] = d['es_marca'].astype(str).str.lower().isin(['true', 't', '1']).astype(int)
d['temporada'] = d['temporada'].fillna('todo_el_anio')
d = d[d['incluir'] & d['tipo_precio'].isin(PESO_FUENTE) & (d['peso_kg'] > 0) & (d['precio_kg'] > 0)].copy()
for col, cats in CATEGORIAS.items():
    d = d[d[col].isin(cats)]
d['y'] = np.log(d['precio_kg'])
d['w'] = d['tipo_precio'].map(PESO_FUENTE)
print(f'{len(d)} registros para entrenar, {d["fuente"].nunique()} fuentes')
print(d.groupby('calidad')['precio_kg'].describe()[['count', '50%', 'min', 'max']].round())

# %% [markdown]
# ## 2. Variables
# Cada categoría se convierte en columnas 0/1 (todas, incluso las que no aparecen en los datos, para que el
# modelo exportado tenga un coeficiente para cada valor posible).

# %%
def matriz(df: pd.DataFrame) -> pd.DataFrame:
    partes = []
    for col, cats in CATEGORIAS.items():
        partes.append(pd.get_dummies(pd.Categorical(df[col], categories=cats), prefix=col, prefix_sep='=').astype(float))
    X = pd.concat(partes, axis=1)
    X.index = df.index
    X['es_marca'] = df['es_marca'].astype(float)
    X['log_peso'] = np.log(df['peso_kg'].astype(float))
    return X

X, y, w, grupos = matriz(d), d['y'].values, d['w'].values, d['fuente'].values

# %% [markdown]
# ## 3. Línea base: mediana por tipo y calidad
# Es lo que haría una persona con una tabla de precios. Si el modelo no le gana, no vale la pena.

# %%
def base_ajustar(df):
    return {
        'tc': df.groupby(['tipo_textil', 'calidad'])['precio_kg'].median().to_dict(),
        'c': df.groupby('calidad')['precio_kg'].median().to_dict(),
        'g': df['precio_kg'].median(),
    }

def base_predecir(m, df):
    return np.array([m['tc'].get((t, c), m['c'].get(c, m['g'])) for t, c in zip(df['tipo_textil'], df['calidad'])])

# %% [markdown]
# ## 4. Validación
# - **Por fuente** (lo exigente): se entrena con todas las importadoras menos una y se prueba con la que quedó fuera.
# - **Aleatoria repetida** (referencia): 5 particiones × 5 repeticiones.
#
# Métricas en pesos por kilo: error absoluto medio (MAE) y error porcentual medio (MAPE).

# %%
def metricas(real, pred):
    return {'mae_kg': float(np.mean(np.abs(real - pred))),
            'mape': float(np.mean(np.abs(real - pred) / real)),
            'mediana_error_pct': float(np.median(np.abs(real - pred) / real))}

def validar(alpha, particion):
    p_mod, p_base, reales, residuos = [], [], [], []
    for tr, te in particion:
        m = Ridge(alpha=alpha).fit(X.iloc[tr], y[tr], sample_weight=w[tr])
        pred_log = m.predict(X.iloc[te])
        p_mod += list(np.exp(pred_log))
        p_base += list(base_predecir(base_ajustar(d.iloc[tr]), d.iloc[te]))
        reales += list(d['precio_kg'].values[te])
        residuos += list(y[te] - pred_log)
    reales = np.array(reales)
    return metricas(reales, np.array(p_mod)), metricas(reales, np.array(p_base)), np.array(residuos)

por_fuente = list(GroupKFold(n_splits=d['fuente'].nunique()).split(X, y, grupos))
aleatoria = list(RepeatedKFold(n_splits=5, n_repeats=5, random_state=42).split(X))

resultados = []
for alpha in [0.1, 0.3, 1, 3, 10]:
    mf, bf, _ = validar(alpha, por_fuente)
    ma, ba, _ = validar(alpha, aleatoria)
    resultados.append({'alpha': alpha, 'MAE modelo (fuente)': mf['mae_kg'], 'MAE base (fuente)': bf['mae_kg'],
                       'MAPE modelo (fuente)': mf['mape'], 'MAPE base (fuente)': bf['mape'],
                       'MAE modelo (aleatoria)': ma['mae_kg'], 'MAE base (aleatoria)': ba['mae_kg']})
tabla = pd.DataFrame(resultados)
print(tabla.round(3).to_string(index=False))

ALPHA = float(tabla.sort_values('MAE modelo (fuente)').iloc[0]['alpha'])
m_f, b_f, residuos = validar(ALPHA, por_fuente)
m_a, b_a, _ = validar(ALPHA, aleatoria)
print(f'\nAlpha elegido: {ALPHA}')
print(f'Por fuente  → modelo MAE ${m_f["mae_kg"]:,.0f}/kg (MAPE {m_f["mape"]:.0%}) vs base ${b_f["mae_kg"]:,.0f}/kg (MAPE {b_f["mape"]:.0%})')
print(f'Aleatoria   → modelo MAE ${m_a["mae_kg"]:,.0f}/kg (MAPE {m_a["mape"]:.0%}) vs base ${b_a["mae_kg"]:,.0f}/kg (MAPE {b_a["mape"]:.0%})')

mejora = 1 - m_f['mae_kg'] / b_f['mae_kg']
if mejora >= 0.05:
    print(f'\nVeredicto: el modelo reduce el error por fuente en {mejora:.0%} frente a la línea base.')
else:
    print(f'\nVeredicto: con estos datos el modelo NO supera claramente a la línea base (diferencia {mejora:+.0%}).'
          '\nLa sugerencia sigue siendo útil como referencia con rango, pero hace falta más datos'
          ' (más fuentes, avisos y transacciones propias) para que el modelo aporte sobre una tabla de medianas.')

# %% [markdown]
# ## 5. Rango (predicción conformal) y confianza
# El ancho del rango sale de los errores fuera de muestra: si el 80 % de los errores (en log) son menores que
# `q`, el rango `[precio·e^-q, precio·e^q]` debería contener el precio real ~80 % de las veces.

# %%
q = float(np.quantile(np.abs(residuos), COBERTURA))
cobertura_real = float(np.mean(np.abs(residuos) <= q))
print(f'q = {q:.3f} → rango ≈ ×{np.exp(-q):.2f} a ×{np.exp(q):.2f} del sugerido; cobertura fuera de muestra {cobertura_real:.0%}')

soporte = d.groupby(['tipo_textil', 'calidad']).size()
soporte_dict = {f'{t}|{c}': int(n) for (t, c), n in soporte.items()}
print('\nEjemplos por tipo y calidad:')
print(soporte.unstack(fill_value=0))

# %% [markdown]
# ## 6. Modelo final y exportación
# Se entrena con todos los datos y se exportan los coeficientes. La función `sugerir_precio` de Supabase los
# usa para calcular la sugerencia al publicar.

# %%
modelo = Ridge(alpha=ALPHA).fit(X, y, sample_weight=w)
coef = {k: round(float(v), 6) for k, v in zip(X.columns, modelo.coef_)}
exportado = {
    'version': VERSION,
    'algoritmo': f'Ridge(alpha={ALPHA}) sobre log(precio_kg)',
    'intercepto': round(float(modelo.intercept_), 6),
    'coef': coef,
    'q': round(q, 6),
    'soporte': soporte_dict,
    'n_min': N_MIN,
    'n_alta': N_ALTA,
    'redondeo': 50,
    'n_entrenamiento': int(len(d)),
    'metricas': {'por_fuente': m_f, 'base_por_fuente': b_f, 'aleatoria': m_a, 'base_aleatoria': b_a,
                 'cobertura_rango': cobertura_real},
}

print('Efecto de cada variable (multiplica el precio por kg):')
for k, v in sorted(coef.items(), key=lambda kv: -abs(kv[1])):
    if k != 'log_peso':
        print(f'  {k:28s} ×{np.exp(v):.2f}')
print(f'  {"log_peso":28s} elasticidad {coef["log_peso"]:+.2f} (doblar el peso cambia el precio/kg ×{2 ** coef["log_peso"]:.2f})')

# %%
def sugerir(formato, tipo, calidad, peso, temporada='todo_el_anio', marca=False, m=exportado):
    z = m['intercepto'] + m['coef'].get(f'formato={formato}', 0) + m['coef'].get(f'tipo_textil={tipo}', 0) \
        + m['coef'].get(f'calidad={calidad}', 0) + m['coef'].get(f'temporada={temporada}', 0) \
        + m['coef']['es_marca'] * int(marca) + m['coef']['log_peso'] * np.log(peso)
    n = m['soporte'].get(f'{tipo}|{calidad}', 0)
    conf = 'alta' if n >= m['n_alta'] else 'media' if n >= m['n_min'] else 'baja'
    qq = m['q'] * (1.5 if conf == 'baja' else 1)
    r = lambda v: int(round(v / m['redondeo']) * m['redondeo'])
    return {'sugerido_kg': r(np.exp(z)), 'min_kg': r(np.exp(z - qq)), 'max_kg': r(np.exp(z + qq)), 'confianza': conf}

ejemplos = [('fardo', 'ropa_adulto', 'primera', 45), ('fardo', 'ropa_adulto', 'crema', 45),
            ('fardo', 'ropa_adulto', 'segunda', 20), ('fardo', 'mezclilla', 'crema', 45),
            ('fardo', 'blancos_hogar', 'primera', 45), ('por_kilo', 'retazos', 'segunda', 30),
            ('fardo', 'ropa_infantil', 'crema', 45)]
print(pd.DataFrame([{'formato': f, 'tipo': t, 'calidad': c, 'peso': p, **sugerir(f, t, c, p)} for f, t, c, p in ejemplos]).to_string(index=False))

# %%
json_modelo = json.dumps(exportado, ensure_ascii=False)
sql = (
    "-- Pegar en Supabase > SQL Editor\n"
    "update modelo_precio set activo = false where activo;\n"
    "insert into modelo_precio (version, parametros, activo)\n"
    f"values ('{VERSION}', $json${json_modelo}$json$::jsonb, true);\n"
)
with open('modelo_precio.json', 'w', encoding='utf-8') as f:
    json.dump(exportado, f, ensure_ascii=False, indent=2)
with open('modelo_precio.sql', 'w', encoding='utf-8') as f:
    f.write(sql)
print(sql[:600] + ('…' if len(sql) > 600 else ''))
try:
    files.download('modelo_precio.sql')  # type: ignore[name-defined]
except NameError:
    pass

# %% [markdown]
# ## 7. Reentrenar
# 1. Agrega precios nuevos a la tabla `precio_referencia` (Table Editor → Insert, o *Import data from CSV*).
#    Los precios **pedidos** en avisos (Yapo, Marketplace) van con `tipo_precio = pedido`; pesan menos.
# 2. Cuando haya ventas en Retelada, se agregan como `tipo_precio = transaccion` (pesan más: son precios reales).
# 3. Exporta la tabla a CSV (Table Editor → Export), vuelve a ejecutar este notebook y pega el nuevo SQL.
#    El modelo anterior queda guardado (inactivo) para comparar versiones.
