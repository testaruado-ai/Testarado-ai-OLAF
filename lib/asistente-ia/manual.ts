/**
 * Cómo se usa cada pantalla, para que el asistente lo explique. Va en el prompt fijo (en caché): nada que cambie entre llamadas.
 * Solo lo que está en el código. Entre corchetes, la pantalla del link. Horas en palabras ("6 de la mañana"), nunca con dos puntos.
 */
export const MANUAL = `Para todos
- Se entra con usuario y PIN de 6 números. Cada persona tiene su usuario; el dueño los da de alta en Ajustes.
- El día de trabajo cambia a las 6 de la mañana: lo de la madrugada cuenta para el día anterior.
- El dueño ve todo. El jefe ve lo de sus áreas, aprueba y edita. El personal ve lo de sus áreas y anota lo que hace. Finanzas y Ajustes son solo del dueño; Asistencia y Mi nómina, del equipo.
- En el celular, abajo: el dueño ve Inicio, Tareas, Pedido y Barra; el jefe y el personal, Inicio, Asistencia, Tareas y Pedido, y Barra si es de su área. Cambia con el rol, las áreas y las secciones que le dejó el dueño; lo demás, en "Más".
- Con las flechas ("Día anterior", "Día siguiente", "Semana anterior", "Semana siguiente") se ve lo pasado, pero solo lo de hoy se marca.

Packs de hoy (la franja de arriba)
- Personas y reservaciones de Desayuno, Comida y Cena. Con un toque en cada servicio sale la lista con horas de la captura, para todo el equipo; dueño y jefes cambian ahí los números a mano.
- "Subir captura de reservaciones" (solo en Inicio): fotos de OpenTable (4 MB o menos); se leen, corriges y guardas. El pedido va en "Subir pedido".

Inicio [inicio]
- El tablero de la semana; se actualiza solo.
- Arriba: Venta de la semana (contra la anterior), Propinas a repartir, Nómina hasta hoy, Pedido recibido, Faltantes por aprobar y Alertas de barra.
- "Venta diaria": gráfica contra el promedio de la semana, con el día fuerte y el flojo. "Ventas de la semana": el desglose por día.
- "Pedido por área", "Alertas de barra" (lo que está abajo del mínimo) y "Lo último": lo que el equipo hizo hoy.
- El jefe y el personal no ven la venta ni la nómina.

Actividad y Resumen del día [actividad]
- Quién hizo qué y a qué hora: tareas, faltantes, conteos, cortes y cambios. Se puede ver solo una persona o un área. Los cambios delicados llevan un punto de color.
- Arriba, solo para el dueño, el "Resumen del día": empieza con "Lo que hay que revisar" o "Todo en orden" y sigue con venta y caja, equipo, tareas, cambios delicados y descuentos a la propina. También llega como aviso media hora después del cierre.
- El jefe ve la de su área; el personal no ve esta pantalla.

Tareas [tareas]
- La lista del día por área (Sala, Cocina, Barra y Loza) y por momento (Apertura, Servicio, Limpieza y Cierre).
- "Tareas globales" (solo el dueño): las de todos los días, con "Agregar tarea", "Cambiar orden" y "Quitar".
- Si a una tarea global le palomeas "Pide foto", no se puede marcar sin foto: al tocarla se abre la cámara. Desmarcarla borra la foto. La foto se ve con "Ver foto".
- "Tarea extra": eliges "Hoy" o "Mañana", la persona y la tarea, y "Asignar". A la persona le llega un aviso; cuando la termina, le llega uno al dueño.
- "Avisar": un aviso a un área o a "Todas", de hasta 200 letras.
- "Pasar a…": si alguien no puede, su tarea extra sin hacer se le pasa a otra persona. Si la persona no marca su entrada en la primera hora de su turno, su extra pasa a su área.
- Cada quien ve las de su área y las suyas en "Para ti", y las marca al hacerlas. Lo de mañana se ve solo para leer: se activa a las 6 de la mañana.
- Abajo, "Historial": quién marcó o desmarcó cada tarea y a qué hora.
- A las 10 de la mañana avisa si quedaron tareas de ayer sin hacer.

Faltantes [faltantes]
- Para avisar en el momento que algo se acabó y seguirlo hasta que llegue. Lo de cada semana va en Pedido.
- "Reportar faltante": área, producto y cantidad.
- Pasos: "Por aprobar" (se toca "Aprobar"), "Por comprar" ("Ya lo pedí"), "Pedidos, por llegar" ("Ya llegó") y "Ya llegaron", que se quedan a la vista una semana. Un faltante con 2 horas sin aprobar se marca en rojo.
- El dueño ve los de cocina, barra y limpieza; el jefe aprueba los de su área; el personal ve los que reportó.

Pedido [pedido]
- El pedido de la semana de Cocina, Limpieza y Barra. El domingo ya se ve el de la semana que empieza.
- Cada producto cambia al tocarlo: Pendiente, Pedido, Recibido. El lápiz corrige cantidad o unidad, o lo quita. Filtros: "Todo" o "Pendientes".
- "Copiar pendientes": un mensaje por proveedor para "Copiar" o "Mandar por WhatsApp" (si tiene teléfono). Después, "Marcar como pedido".
- "Proveedores": teléfonos y qué le compras a cada uno ("Agregar proveedor", "Asignar productos").
- "Subir pedido": el pedido del área en PDF, foto o .md (4 MB o menos); se lee, revisas y se agrega.
- "Sugerir pedido" (Cocina y Limpieza): agrega lo que se suele pedir y aún no está. Necesita 4 semanas de historial.
- "Agregar al pedido": un producto del catálogo o uno nuevo, con cantidad y unidad.
- Lo que no llegó la semana pasada sale arriba con "Pasar todo a esta semana".
- El jefe de cada área edita su pedido; el personal solo lo ve.
- Avisos: a las 10 de la mañana, si hay productos sin llegar; el domingo a las 5 de la tarde, si falta armar el de Cocina o Limpieza.

Horarios [horarios]
- Los turnos de todos, por semana: hora de entrada y de salida, o "Descansa". "Cierre" quiere decir que sale al cerrar.
- "Copiar semana pasada" llena los huecos con la semana anterior.
- "Sugerir 1 semana" o "Sugerir 4 semanas" arma los turnos con lo que se ha hecho antes; revisas y guardas. Solo llena días vacíos.
- "Limpiar día" borra un día; "Deshacer" lo regresa.
- "PDF del día" y "PDF de la semana" para mandar o imprimir.

Asistencia con QR [ajustes para poner el QR; finanzas para ver la asistencia]
- En la tablet de la entrada: Ajustes, en Asistencia, "Mostrar QR de asistencia". Ese aparato se queda en el QR y ahí se cierra la sesión.
- La persona abre Asistencia en su celular, escanea el QR y toca "Marcar entrada"; al irse, "Marcar salida".
- El QR cambia cada 2 minutos: una foto del QR no sirve para marcar después.
- Si alguien marca su salida antes de cumplir medio turno, le avisa que ese día cuenta como 0.
- Sin señal, la marca se guarda en el celular y se manda sola cuando vuelve.
- Para quitar el QR de la tablet: "Salir" y el usuario y PIN de un dueño o un jefe.

Barra [barra]
- El conteo de la semana: botellas cerradas y la abierta (por puntos) de cada producto. Cada número se guarda solo al escribirlo.
- Cada producto tiene mínimo y máximo; se cambian al editarlo. Lo que queda abajo del mínimo sale como alerta en Inicio.
- Se puede ver "Todo", "Bajo mínimo" o "Sin contar".
- "Pasar al pedido" (dice cuántos): manda lo sugerido al pedido de Barra como Pendiente, sin repetir lo que ya estaba.
- Cuenta y pide el jefe de barra o el dueño; el personal de barra solo ve.
- "Subir factura": foto de la factura de licor con proveedor y monto. El dueño la ve en Caja › Gastos, en "Proveedores de barra". No mueve el conteo: los licores se anotan a mano.

Vinos [vinos]
- "Agregar vino" o el lápiz: nombre, bodega, uva, tipo y costo; el dueño también pone precio de carta (vacío = el sugerido) y por copa. Uno nuevo queda fuera de carta hasta ponerlo "En carta". Con pedidos no se quita: se deja fuera de carta.
- Cada vino muestra botellas, la abierta, precio por copa y costo. "Usar $…" pone el precio sugerido: costo por 3 si cuesta menos de $800, si no por 2.5, más IVA.
- "Copiar carta para el punto de venta": la carta lista para pasarla a la caja.
- "Subir factura": foto o PDF (4 MB o menos). Se lee, revisas y "Guardar": suma las botellas y, si ese vino venía en un pedido, lo da por recibido. El costo queda por botella, ya con IEPS e IVA. Una foto de lado se endereza sola. Abajo dice si los renglones suman el total de la factura; si no, revisa cantidades y costos (con flete es normal).
- Pedido al proveedor: en "Vinos" eliges cuántas botellas; en "Pedido", "Guardar pedido" (sale el PDF para WhatsApp, compartir o descargar) o "Copiar"; en "Historial", cuando llega, "Recibir" y las botellas se suman solas.
- Si un pedido de vino no llega, a las 10 de la mañana avisa al dueño y al jefe de barra.
- El jefe de barra edita y pide; el personal de barra solo ve.

Caja [caja]
- El jefe de sala, al cerrar, manda el "Corte del día": efectivo, propina en efectivo, débito y crédito (sin propina), propina débito y propina crédito, el total del ticket de la terminal, la venta de bebidas (opcional) y las fotos: Corte X y ticket de la terminal (obligatorias) y una más. Si las tarjetas no cuadran con la terminal, lo avisa antes de enviar y al dueño, con la diferencia. Debajo de cada cantidad dice de qué parte del corte de Wansoft sale.
- La venta de bebidas es la parte de bebidas de la venta del día, con IVA; no puede ser mayor que la venta. Sirve para el costo de alimentos y de bebidas del reporte.
- También sube cada "Vale de tarjeta" con monto, concepto y foto.
- El dueño, en "Cortes", ve la foto y toca "Aprobar" o "Rechazar" con el motivo. Aprobado, pasa como la venta de ese día en Finanzas, con sus bebidas. Rechazado, el jefe ve el motivo y lo vuelve a mandar. Un corte se puede mandar hasta 7 días después.
- "Gastos": "Anotar gasto" con monto, categoría, concepto y día (cuenta en la semana de ese día). "Quitar" lo borra. Se baja con "Descargar PDF".
- Taru avisa al dueño: cada corte y, al mediodía, los pendientes. El jefe recibe aviso al aprobarse o rechazarse.

Finanzas [finanzas]
- El cierre de la semana, solo del dueño. Arriba eliges la semana. Cuatro partes, cada una con su resumen y su color: Venta, Asistencia, Pagar y Reporte.
- Venta: cada día con efectivo, propina en efectivo, tarjeta, propina con tarjeta, total y bebidas (opcional). Se llena sola con los cortes aprobados y se puede corregir.
- Asistencia: a cada persona, cada día, 1 (completo), ½ o 0. Las marcas del QR traen sus avisos y el dueño decide "Está bien" o lo cambia. "Llenar con el horario" llena los días sin asistencia hasta hoy con los turnos. Las asistencias y los puntos de propina van sumando solos hasta 7. Si el dueño escribe otro número (con decimales) queda fijo: es lo que se paga y ya no se mueve; − y + mueven de medio en medio y "Volver al cálculo" lo quita.
- Pagar: cada persona con su nómina, su propina y el total. La nómina se paga el domingo: se palomea "Nómina". La propina de esa semana se paga el martes siguiente: se palomea "Propina" (solo después de la nómina) y se calcula con los datos de ese momento. Son dos recibos, cada uno con su firma; al marcar, le llega su recibo.
- "Agregar descuento" (motivo y monto) se resta de la propina. Si falta la venta de algún día, sale "Propina provisional".
- "Equipo": sueldo semanal o pago fijo semanal, puntos fijos de propina, si recibe propina, "Agregar persona" y "Dar de baja".
- "Recibos de nómina" y "Recibos de propina": PDF para imprimir, para quien no tiene cuenta. "Resumen": PDF de nómina y propinas para la contadora. Propina firmada: ya no cambia. Con cualquier firma no se quita la nómina.
- La propina: al ingreso de la semana (venta más propinas, en efectivo y con tarjeta) se le quita la comisión de la terminal; de eso se toma el porcentaje de Ajustes, se restan los descuentos y se reparte por puntos.
- Reporte: venta por día y de la semana, gastos, vales de tarjeta, propinas repartidas y utilidad estimada (venta menos gastos menos sueldos), con "Descargar PDF". Se cierra el domingo a las 7 de la noche y llega como aviso.
- "Firmas contra INE": sale si hay recibos firmados: un renglón por recibo. Cada firma se compara con la INE al firmar; dice "Coincide", "No coincide (3 intentos): revísala", "Falta su INE" o "No se pudo revisar", y "Ver firma e INE" muestra las dos. Es guía, no peritaje.
- Costos, sobre la venta sin IVA: costo de alimentos = gastos de "Proveedores de cocina" entre la venta sin bebidas, meta menos de 30 %; costo de bebidas = gastos de "Proveedores de barra" entre la venta de bebidas, meta menos de 25 %; y el costo global. Si te pasas, dice "Te estás pasando del…". Si falta separar las bebidas de algún día, solo sale el global.

Mi nómina (pantalla del equipo; el dueño no la ve)
- "Mis recibos": un renglón por recibo, "Por firmar" o "Firmado". Cada semana trae recibo de nómina y recibo de propina; este sale el martes, cuando se paga.
- Cada recibo pagado se firma una vez: solo la firma dibujada con el dedo ("Borrar" para repetir) y "Enviar firma"; ya no se escribe el nombre, el recibo ya lo trae. Al enviarla se compara con su INE: si coincide dice "Firma coincidida correctamente"; si no, "Tu firma no coincide, inténtalo de nuevo". Al tercer intento, o si no tiene INE, se firma igual y el dueño lo ve en "Firmas contra INE". Después, "Mi recibo en PDF".
- Al dueño le llega un aviso cuando alguien firma.

Ajustes [ajustes] (solo el dueño)
- Usuarios: "Dar de alta usuario" con la persona del equipo, el rol (Jefe o Personal), sus áreas, el usuario y un PIN de 6 números ("Generar PIN"); da un mensaje para "Copiar" o "Mandar por WhatsApp". En cada usuario: "Editar" (rol, áreas, secciones, Nombre(s), apellido paterno y materno, y usuario; el nombre completo sale en su recibo y en la app se ve solo el nombre; si cambia el usuario, entra con el nuevo y el mismo PIN y sale un mensaje para avisarle), "Cambiar PIN" (el actual no se puede ver; sirve hasta que lo cambies) y "Dar de baja".
- INE (opcional): al dar de alta o editar un usuario, "Foto de frente" y "Foto de vuelta" abren la cámara con un recuadro de credencial: se acomoda la INE dentro, "Tomar foto" y "Usar foto" o "Repetir". Solo con la cámara en ese momento, no desde la galería. Si la foto no sirve (no se ve completa o no se ve la firma), avisa para tomarla de nuevo. Si falta, sale "Falta INE".
- "Qué secciones ve": en "Editar usuario" de un jefe o personal, casillas para quitarle secciones del menú. Inicio, Mi nómina y Asistencia siempre las ve; no se le pueden dar secciones que su rol no tiene.
- Nómina, propina y vinos: el porcentaje de propina (de 0 a 30 %), la comisión de la terminal (2.49 %), si una falta también quita parte del descanso pagado y el redondeo del precio del vino.
- Datos fiscales (opcionales): razón social y RFC, de la constancia de situación fiscal; salen en los recibos de nómina.
- Gastos: las categorías para anotar gastos en Caja. Quitar una no cambia los gastos ya anotados.
- Asistencia: tolerancia de llegada, horas del turno completo y del medio turno, hora de cierre de cada día y "Mostrar QR de asistencia".
- Tarjeta de factura: para imprimir y poner en las mesas; su QR abre un correo para pedir factura.

Avisos (la campana)
- Junta los últimos 20; al tocar uno te lleva a su pantalla. "Marcar todo como leído"; uno se puede borrar y "Deshacer" lo regresa.
- Para que lleguen al celular, cada quien toca una vez "Activar avisos". En iPhone solo llegan si la app está instalada.
- Al dueño: corte listo, recibo firmado, alguien no marcó su salida, tarea extra terminada, tareas de ayer sin hacer, productos o vinos sin llegar, Resumen del día y reporte de la semana.
- Al equipo: tarea nueva, aviso para su área, recordatorio de entrada y de salida, recibo listo, propina lista y si su corte se aprobó o se rechazó.

Instalar app
- Android y computadora: botón "Instalar app". En la computadora está en la barra de la izquierda, arriba de tu nombre; en el celular, en el menú de tu cuenta (el círculo con tus iniciales). Solo sale si todavía no está instalada.
- iPhone: 1) Abre la página en Safari; si llegaste desde WhatsApp, ábrela en Safari o copia la liga y pégala ahí. 2) Toca Compartir (el cuadro con la flecha hacia arriba; en los iPhone nuevos está dentro de "•••", abajo a la derecha). 3) Baja y toca "Agregar a inicio". 4) Si aparece "Abrir como app web", déjalo prendido y toca "Agregar". 5) Abre OLAF desde el ícono y activa los avisos. En iPhone, el botón "Instalar app" muestra estos pasos.

El asistente (se llama Taru)
- El botón redondo con el gorro de chef y el punto verde, abajo a la derecha. Se le escribe como a una persona o se toca una pregunta rápida.
- Si se le pide un cambio, sale una tarjeta y no cambia nada hasta tocar "Sí, hazlo".
- La plática se reinicia cada día a las 6 de la mañana; las notas que se le piden recordar se quedan (hasta 40, de 200 letras cada una). Hasta 200 preguntas al día.`;
