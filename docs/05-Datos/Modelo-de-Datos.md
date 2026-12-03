# Modelo de datos — Control de Actividades

Este documento define el modelo lógico mínimo para las [historias de usuario](../04-Casos%20de%20Uso/Historias-de-Usuario.md), a partir de los [requisitos funcionales](../02-Requisitos/Requisitos-Funcionales.md). El diseño utiliza localStorage desde el inicio del desarrollo. HU-01 implementa la lectura, HU-02 el registro, HU-03 los cambios entre Pendiente y En curso y HU-05 la finalización con fecha UTC.

## Entidad Tarea

Una **Tarea** representa un pendiente personal que puede pasar por los estados del tablero hasta completarse. Su identificador permite conservar la misma tarea al cambiarla de columna y reconocerla al repetir una operación.

| Atributo | Tipo lógico | Obligatorio | Descripción y reglas |
| --- | --- | --- | --- |
| `id` | UUID | Sí | Clave primaria. Identifica de forma única a la tarea y se conserva durante su existencia. |
| `titulo` | Texto | Sí | Nombre visible de la tarea. Debe contener al menos un carácter distinto de espacios. Se puede cambiar mientras la tarea está pendiente o en curso. |
| `subtareas` | Lista de objetos | No | Cada entrada conserva un `id` único dentro de la tarea, un `titulo` de texto y una marca booleana `completada`. Las marcas se pueden cambiar en tareas en curso. La ausencia del atributo representa una tarea sin subtareas. |
| `estado` | Valor enumerado | Sí | Solo admite `pendiente`, `en_curso` o `completada`. Las tareas nuevas se crean con `pendiente`. |
| `fecha_finalizacion` | Instante con referencia temporal explícita | Solo al completar | Es nula en tareas pendientes o en curso. Al completar, guarda el momento de finalización y permanece inmutable. Se representa en UTC y se interpreta en America/Lima para las fechas y el conteo semanal. |

Cada tarea se representa como un objeto dentro de un arreglo JSON en localStorage. El identificador UUID, el título y el estado son cadenas. `fecha_finalizacion` es una cadena ISO 8601 en UTC o `null`. La lectura acepta tareas anteriores sin subtareas, así como subtareas guardadas como textos u objetos sin identificador. A las entradas antiguas se les asigna un identificador estable según su posición inicial, que se conserva en el siguiente guardado. Para las subtareas que eran textos, la marca inicial se obtiene del estado de la tarea y queda marcada si la tarea ya está completada. La consulta por sí sola no escribe en localStorage.

## Diagrama del modelo

![Modelo lógico de Tarea con identificador, título, subtareas opcionales, estado y fecha de finalización.](diagramas/Modelo-de-Datos.svg)

### Explicación del diagrama

El rectángulo representa la única entidad persistida del modelo: **Tarea**. Cada fila identifica uno de sus atributos. La marca **PK** señala el identificador único del modelo lógico y la columna de nulabilidad indica si el atributo puede carecer de valor. En localStorage, la validación de la aplicación deberá garantizar la unicidad del identificador.

El modelo tiene una sola entidad, por lo que no hay relaciones ni claves foráneas. El **Usuario** es el actor del sistema, sin una cuenta almacenada. Las columnas del tablero corresponden al atributo `estado`; el tablero se obtiene agrupando las tareas. La ocupación de En curso y el avance semanal son resultados calculados a partir de esas tareas.

## Estados y transiciones

| Valor de `estado` | Etiqueta en el tablero | Destinos permitidos | `fecha_finalizacion` |
| --- | --- | --- | --- |
| `pendiente` | Pendiente | En curso, si hay capacidad, o Completadas. | Nula. |
| `en_curso` | En curso | Pendiente o Completadas. | Nula. |
| `completada` | Completadas | Permanece completada; no puede reabrirse. | Obligatoria e inmutable. |

La creación y los movimientos están definidos en RF-02 y RF-03. Una tarea pertenece a una sola columna según su estado guardado.

## Reglas de integridad

- Cada tarea tiene un identificador único. Moverla conserva ese identificador y su título, sin generar otra tarea.
- Una tarea tiene fecha de finalización si y solo si está completada. El nuevo estado, la fecha y las subtareas marcadas se guardan juntos en una sola escritura. El cierre admite subtareas sin marcar y las marca automáticamente.
- Los cambios de marca comprueban dentro del mismo bloqueo que la tarea guardada siga en **En curso**.
- Repetir la finalización de una tarea ya completada conserva su fecha original y no registra otra finalización.
- El conjunto de tareas con `estado = en_curso` admite un máximo de **10**. La regla se comprueba al guardar y debe mantenerse ante operaciones desde dos pestañas.
- Alcanzar el máximo permite seguir creando tareas pendientes y sacar tareas de En curso. Las **200 tareas totales** son el volumen de evaluación de rendimiento, sin constituir un límite de creación.
- Una escritura fallida se comunica como error y no se confirma como guardada. Los movimientos fallidos no deben perder ni duplicar tareas.

La aplicación deberá validar la colección al leer y guardar: identificadores únicos, títulos no vacíos, estados válidos y correspondencia entre estado completado y fecha de finalización. Los datos inválidos o una lectura fallida deben comunicarse como error, sin presentarlos como una colección vacía.

El registro, los movimientos de HU-03 y la finalización de HU-05 leen la colección vigente dentro de un bloqueo exclusivo de Web Locks llamado `control-de-actividades:tareas`. El registro añade un pendiente con UUID y fecha nula. El movimiento cambia solo el estado, comprueba la capacidad antes de ingresar a En curso y rechaza tareas completadas. La finalización obtiene el instante UTC dentro del bloqueo y guarda juntos estado y fecha en una escritura del arreglo completo. Una tarea ya completada devuelve su fecha original sin volver a escribir. La espera del bloqueo se cancela a los 2,5 segundos sin escritura tardía. Las pruebas automatizadas usan bloqueos simulados; HU-04 y HU-05 documentan contención real de dos ingresos y dos cierres.

## Datos calculados

| Dato | Cálculo |
| --- | --- |
| Tareas de cada columna | Agrupar por `estado`. |
| Ocupación de En curso | Contar las tareas con `estado = en_curso` y mostrar el resultado junto al máximo de 10. |
| Avance semanal | Contar cada tarea completada una sola vez, utilizando `fecha_finalizacion` dentro del intervalo de la semana consultada. Si la consulta termina correctamente sin finalizaciones en ese periodo, el resultado es 0. |

La semana comienza el **lunes a las 00:00 en America/Lima (Perú)**, incluyendo ese instante, y termina al comenzar el lunes siguiente, sin incluir ese límite final. El intervalo mostrado y el conteo usan esa zona, independientemente de la configuración del dispositivo o del servidor, según [RF-06](../02-Requisitos/Requisitos-Funcionales.md#rf-06-consultar-el-avance-semanal).

Estos resultados se calculan desde las tareas guardadas; no requieren una entidad Semana ni un contador de finalizaciones persistido.

## Persistencia en localStorage

La clave `control-de-actividades:tareas` contiene un arreglo JSON con todas las tareas, incluidas las completadas. Una clave ausente y un arreglo vacío representan un tablero sin tareas. Un contenido vacío, JSON inválido o una colección inconsistente producen un error de lectura de datos, sin tratarlo como un tablero vacío.

Ejemplo del formato de almacenamiento; no se carga automáticamente en la aplicación:

```json
[
  {
    "id": "10000000-0000-4000-8000-000000000001",
    "titulo": "Preparar la revisión semanal",
    "subtareas": [{ "id": "20000000-0000-4000-8000-000000000001", "titulo": "Preparar agenda", "completada": false }],
    "estado": "pendiente",
    "fecha_finalizacion": null
  }
]
```

La consulta no escribe ni inicializa la clave. El registro inicializa el arreglo al guardar la primera tarea y conserva todas las tareas existentes al añadir las siguientes. Los movimientos de HU-03 conservan este modelo, sin duplicar ni eliminar tareas. Una lectura fallida o un contenido inválido impiden escribir. El avance semanal se calcula desde las fechas guardadas, sin persistir contadores adicionales.

La eliminación usa el mismo bloqueo exclusivo que los demás cambios. Guarda el arreglo sin la tarea indicada, incluidas sus subtareas y su fecha de finalización. Si el registro ya no existe, devuelve la colección actual sin escribir. El avance semanal deja de contar la tarea eliminada.

La edición aplica los cambios a la tarea vigente dentro del bloqueo. Conserva su estado y las marcas de las subtareas que permanezcan. Los identificadores permiten quitar o marcar la subtarea elegida aunque su posición en la lista haya cambiado entre pestañas.

Los datos quedan asociados al mismo sitio y navegador. La recarga y la reapertura recuperan la información mientras se conserven sus datos locales, sin sincronización entre navegadores o dispositivos.

**No habrá respaldos ni restauración.** Si se borran los datos del sitio o del navegador, las tareas se pierden para la aplicación. Los errores de lectura y escritura mantienen las reglas de integridad de los [requisitos no funcionales](../02-Requisitos/Requisitos-No-Funcionales.md).

## Límites y estado

El modelo respeta el [alcance del MVP](../03-Alcance/Alcance-MVP.md) y sus [exclusiones](../03-Alcance/Fuera-de-Alcance.md). Las subtareas forman parte del registro de la tarea y se conservan al moverla o completarla.

**Estado:** lectura de HU-01, registro de HU-02, movimientos de HU-03 y finalización de HU-05 implementados. HU-07 implementa el avance semanal desde las fechas guardadas, con pruebas de límites y zonas del dispositivo. Las verificaciones se detallan en [HU-01](../04-Casos%20de%20Uso/HU-01.%20Consultar%20mi%20tablero.md#verificación-de-esta-entrega), [HU-02](../04-Casos%20de%20Uso/HU-02.%20Registrar%20un%20pendiente.md#verificación-en-navegador-y-pendientes), [HU-03](../04-Casos%20de%20Uso/HU-03.%20Actualizar%20lo%20que%20estoy%20haciendo.md#verificación-en-navegador-y-pendientes) y [HU-05](../04-Casos%20de%20Uso/HU-05.%20Completar%20una%20tarea.md#verificación-en-navegador-y-pendientes).
