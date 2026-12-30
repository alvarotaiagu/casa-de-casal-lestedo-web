/* Genera las fuentes de las cuatro páginas legales (spec 001 §3.1.8 bis):
   paginas/<slug>.src.html, que construir.mjs saca a <slug>/index.html con la
   cabecera, el pie y el aviso de cookies comunes (parciales/).
   Uso: node scripts/legales.mjs  (después, node construir.mjs)
   Los textos se cambian AQUÍ, no en paginas/*.src.html (se sobrescriben).
   Cada legal lleva (spec 002 §3.3, plan PD-8 bis):
     - titulo: el del <title> y og:title, seguido de « · Casa de Casal»;
     - h1: el título que se ve en la página;
     - descripcion: la meta description, de 110 a 155 caracteres, que dice qué
       contiene la página (sin precios ni «Booking»); el script falla si no.
   El 404 ya no sale de aquí: 404.src.html se edita a mano (§9).
   El titular y el NIF los dio Patricia el 2026-12-05 (P-05): persona física, con su DNI.
   Inglés y francés (spec 004 §3.7, plan PD-5 y PD-7): los cuatro se traducen con
   el diccionario como las demás páginas, y llevan
     - debajo del título, la nota «si hay dudas, vale el castellano» (NOTA), con
       data-solo-traducida: sale solo en inglés y en francés. El enlace va a la
       misma página en castellano, con su título castellano: translate="no" (en
       la clave es una marca vacía, <a1/>, y así hay una sola clave para los
       cuatro) y data-idioma-fijo="es" (no pasa a la ruta del idioma; la
       construcción le pone lang="es" y hreflang="es");
     - el aviso legal, al final, el apartado «Idiomas» (IDIOMAS), con
       data-con-idiomas: con solo el castellano activo no sale (PD-5).
       {{idiomas.lista}} lo rellena la construcción con los idiomas activos.
   Las líneas de la analítica (spec 005 §3.6) llevan data-si="analitica": salen
   solo con analitica.token en datos/dominio.json (scripts/lib/condiciones.mjs),
   pero sus frases se traducen siempre. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const TITULAR = `<dl>
  <dt>Titular</dt><dd translate="no">Patricia Calvelo Casal</dd>
  <dt>NIF</dt><dd translate="no">78793784Q</dd>
  <dt>Nombre comercial</dt><dd>Casa de Casal</dd>
  <dt>Domicilio</dt><dd>Rúa Pedro Ballesteros, 17 · 15881 Lestedo, Boqueixón (A Coruña)</dd>
  <dt>Teléfono</dt><dd><a href="tel:+34698148323">698 148 323</a></dd>
  <dt>Correo</dt><dd><a href="mailto:info@casadecasal.com">info@casadecasal.com</a></dd>
</dl>`;

// spec 004 §3.7: la nota de los legales traducidos. Su texto castellano es la
// clave del diccionario; lo que se ve es su traducción («This is a translation
// of the Spanish text. If in doubt, the Spanish version applies: …»)
const NOTA = (slug, h1) => `<p class="nota-idioma" data-solo-traducida>Esto es una traducción del texto en castellano. Si hay dudas, vale la versión en castellano: <a href="{{raiz}}${slug}/" translate="no" data-idioma-fijo="es">${h1}</a>.</p>`;

// los carteles de las ayudas, tal como los mandó Patricia (D-033); el pie los enlaza con #ayudas-publicas
const AYUDAS = `
<section id="ayudas-publicas" class="ayudas">
<h2>Ayudas públicas</h2>
<p>Casa de Casal ha recibido estas ayudas. Toca un cartel para verlo en grande.</p>
<a href="{{raiz}}marca/ayuda-inega-2025.png"><img src="{{raiz}}marca/ayuda-inega-2025.png" width="790" height="515" loading="lazy" alt="Instituto Enerxético de Galicia. Convocatoria de subvenciones para proyectos de mejora energética dirigida al sector servicios. Programa Bono Enerxía Peme 2025 (IN417Z): «Sustitución de equipamiento en el establecimiento por uno más eficaz para la mejora del gasto energético». Operación cofinanciada por la Xunta de Galicia. Conseguir una economía más limpia y sostenible."></a>
<a href="{{raiz}}marca/ayuda-turismo-2026.png"><img src="{{raiz}}marca/ayuda-turismo-2026.png" width="1152" height="864" loading="lazy" alt="Xunta de Galicia y Xacobeo 2027. Subvenciones para actuaciones de mejora de las infraestructuras de los establecimientos turísticos de alojamiento y de restauración. Procedimiento TU503A, convocatoria 2026. Actuación subvencionada: actuaciones de renovación y modernización de las instalaciones y digitalización. Organismo concedente: Agencia de Turismo de Galicia, Presidencia de la Xunta de Galicia. Anualidad: 2026. Beneficiaria: Patricia Calvelo Casal. Actuación subvencionada por la Xunta de Galicia."></a>
</section>`;

// spec 004 §3.7: el apartado «Idiomas» del aviso legal, con su texto literal
const IDIOMAS = `
<section id="idiomas" data-con-idiomas>
<h2>Idiomas</h2>
<p>La web está en {{idiomas.lista}}. Las versiones que no están en castellano son traducciones. En este aviso legal y en las páginas de privacidad, cookies y accesibilidad, si no dicen lo mismo, vale la versión en castellano. En las condiciones de reserva, el texto original es el castellano.</p>
</section>`;

const paginas = {
  'aviso-legal': {
    titulo: 'Aviso legal',
    h1: 'Aviso legal',
    descripcion: 'Quién es el titular de casadecasal.com, condiciones de uso de la web, propiedad intelectual de textos y fotos, responsabilidad y ley aplicable.',
    cuerpo: `
<p>En cumplimiento del artículo 10 de la Ley 34/2002, de Servicios de la Sociedad de la Información y de Comercio Electrónico (LSSI-CE), estos son los datos del titular de esta web:</p>
${TITULAR}
<p>Establecimiento de turismo rural inscrito en el Registro de Empresas y Actividades Turísticas de Galicia con el número <b class="nw">TR-CO-000081</b>.</p>
<h2>Uso de la web</h2>
<p>Esta web informa sobre Casa de Casal y permite reservar directamente. Quien la usa se compromete a hacerlo de buena fe y conforme a la ley.</p>
<p>Las reservas y los pagos se hacen en el buscador de Mr Plan (RuralGest), que se abre dentro de esta web con sus propias condiciones. Las de la estancia (anticipo y cancelación) están en {{enlace:condiciones-de-reserva|Condiciones de reserva}}.</p>
<h2>Propiedad intelectual</h2>
<p>Los textos, el logotipo y las fotografías son del titular o se usan con su permiso. No se pueden reproducir sin autorización.</p>
<p>Los tiempos en coche se han calculado con datos de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© colaboradores de OpenStreetMap<span class="vh"> (se abre en otra pestaña)</span></a> (licencia ODbL) y el servicio OSRM. El tiempo del Pico Sacro viene de <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo<span class="vh"> (se abre en otra pestaña)</span></a> (CC BY 4.0).</p>
<p>El Pico en 3D usa el modelo digital del terreno MDT05 y la ortofoto PNOA, © <a href="https://www.ign.es" target="_blank" rel="noopener">Instituto Geográfico Nacional<span class="vh"> (se abre en otra pestaña)</span></a> (CC BY 4.0).</p>
<h2>Responsabilidad</h2>
<p>Las distancias, los tiempos de viaje y la hora a la que sale el sol son aproximados. Los enlaces a otras webs (Google Maps, WhatsApp) llevan a servicios de terceros con sus propias condiciones.</p>
<h2>Ley aplicable</h2>
<p>Estas condiciones se rigen por la ley española. Para cualquier reclamación, escríbenos o llámanos: buscaremos siempre una solución amistosa.</p>
${AYUDAS.trim()}
${IDIOMAS.trim()}`,
  },
  privacidad: {
    titulo: 'Privacidad',
    h1: 'Política de privacidad',
    descripcion: 'Qué datos personales tratamos cuando nos escribes o reservas, para qué los usamos, cuánto tiempo los guardamos y cómo ejercer tus derechos.',
    cuerpo: `
<h2>Responsable</h2>
${TITULAR}
<h2>Qué datos tratamos y para qué</h2>
<p>Solo los que nos mandas al hacer una consulta o una reserva (por WhatsApp, teléfono o correo): nombre, móvil, correo, fechas, número de personas y lo que quieras contarnos. Los usamos para contestarte y, si reservas, para gestionar tu estancia. Además, al visitar la web se registra tu dirección IP (más abajo, en «Con quién se comparten»).</p>
<p>Si reservas en la web, tus datos (nombre, correo, móvil, fechas y el pago) los escribes en el buscador de Mr Plan, de RuralGest, que los recibe y los guarda por cuenta de Casa de Casal para gestionar la reserva y el cobro. Esta web no los lee ni los guarda. El pago con tarjeta lo confirma tu banco.</p>
<h2>Base legal y plazos</h2>
<p>La base es tu consentimiento al escribirnos y, si reservas, la ejecución del contrato de alojamiento. Conservamos los datos el tiempo necesario para atender la consulta y, en las reservas, los plazos que exige la ley (incluido el registro de viajeros). <span data-si="analitica">Para contar las visitas, sin cookies, nuestro interés legítimo en saber cuánta gente visita la web y qué páginas lee.</span></p>
<h2>Con quién se comparten</h2>
<p>Con IONOS, que aloja esta web, y con Dinahosting, que aloja el correo de Casa de Casal. Los dos tratan esos datos por nuestra cuenta, como encargados del tratamiento. IONOS, como cualquier servidor, registra la dirección IP de cada visita, por seguridad (nuestro interés legítimo), y la guarda anonimizada, solo el tiempo que IONOS fija para ello; después la borra. <span data-si="analitica">Con Cloudflare, que cuenta las visitas de la web sin cookies (más en Cookies).</span> Con RuralGest (Mr Plan), que guarda los datos de las reservas por nuestra cuenta, y con tu banco o la entidad que procese el pago. Si abres el buscador de reservas, YouTube (Google) recibe tu dirección IP y pone sus cookies (más en Cookies). Con nadie más, salvo obligación legal. Si nos escribes por WhatsApp, ese servicio trata el mensaje según sus propias políticas.</p>
<h2>Tus derechos</h2>
<p>Puedes pedir el acceso, la rectificación, la supresión, la oposición, la limitación o la portabilidad de tus datos en <a href="mailto:info@casadecasal.com">info@casadecasal.com</a>. Si crees que no se han respetado, puedes reclamar ante la Agencia Española de Protección de Datos (<a href="https://www.aepd.es" target="_blank" rel="noopener">aepd.es<span class="vh"> (se abre en otra pestaña)</span></a>).</p>
<h2>Lo que guarda esta web en tu navegador</h2>
<p>Tres marcas técnicas, sin ningún dato personal:</p>
<ul>
  <li><code>casal-cookies</code>, en el almacenamiento local, para recordar que ya has visto el aviso de cookies.</li>
  <li><code>cdc-cortina</code>, en el almacenamiento de la sesión, para no repetir la entrada de la portada cada vez que vuelves a ella. Se borra sola al cerrar el navegador.</li>
  <li><code>cdc-mrplan</code> (almacenamiento de la sesión): recuerda que has pedido abrir el buscador de reservas, para no volver a preguntártelo en la misma visita. Es técnica y se borra sola al cerrar el navegador.</li>
</ul>
<p>Más detalles en <a href="{{raiz}}cookies/">cookies</a>.</p>`,
  },
  cookies: {
    titulo: 'Cookies',
    h1: 'Política de cookies',
    descripcion: 'Qué guarda esta web en tu navegador (ninguna cookie propia de análisis ni de publicidad) y qué servicios de terceros usa, como Google Maps o Mr Plan.',
    cuerpo: `
<p>Esta web no usa cookies propias de análisis ni de publicidad.</p>
<h2>Lo que se guarda en tu navegador</h2>
<ul>
  <li><b>casal-cookies</b> (almacenamiento local): recuerda que has visto el aviso, para no enseñártelo en cada visita. Es técnica y no caduca sola; puedes borrarla desde tu navegador.</li>
  <li><b>cdc-cortina</b> (almacenamiento de la sesión): recuerda que ya has visto la entrada de la portada, para no repetirla cada vez que vuelves a ella. Es técnica y se borra sola al cerrar el navegador.</li>
  <li><b>cdc-mrplan</b> (almacenamiento de la sesión): recuerda que has pedido abrir el buscador de reservas, para no volver a preguntártelo en la misma visita. Es técnica y se borra sola al cerrar el navegador.</li>
</ul>
<h2>Servicios de terceros</h2>
<ul>
  <li data-si="analitica"><b>Cloudflare Web Analytics</b>: cuenta las visitas sin cookies y sin guardar nada en tu navegador. Cloudflare recibe tu dirección IP para contarlas y puede tratar esos datos fuera de la Unión Europea, con las garantías del Marco de Privacidad de Datos UE-EE. UU.</li>
  <li><b>Google Maps</b>: el mapa de «Cómo llegar» solo se carga si pulsas «Ver el mapa». A partir de ese momento, Google puede instalar sus cookies.</li>
  <li><b>Open-Meteo</b>: al llegar a la sección del Pico Sacro, la web pide a Open-Meteo el tiempo de ahora en la cumbre. Recibe tu dirección IP y no instala cookies.</li>
  <li><b>Mr Plan</b> (el buscador de reservas, de RuralGest): solo se carga si pulsas «Ver disponibilidad y precio», «Buscar estas fechas», «Abrir el buscador» o «Ver tu reserva», y en la misma visita ya no vuelve a preguntar. Carga sus programas desde mrplan.es y ruralgest.net, las letras de Google Fonts y la API de YouTube (Google), que instala cookies para medir visitas y personalizar publicidad: VISITOR_INFO1_LIVE, VISITOR_PRIVACY_METADATA, __Secure-YNID y __Secure-ROLLOUT_TOKEN, de seis meses, e YSC, que se borra al cerrar el navegador. Google puede tratar esos datos fuera de la Unión Europea. Mr Plan guarda en tu navegador TBudget_versionMotor, iDB_MrPlan_activo y lsf_HerenciaFechas (las fechas que buscaste y tu cesta). Si no las quieres, reserva por teléfono o WhatsApp. Para retirar tu permiso, pulsa «Preferencias de cookies» en el pie; para borrar las cookies de YouTube que ya estén puestas, bórralas desde la configuración de tu navegador (cookies del sitio youtube.com).</li>
</ul>
<p>Las letras y los programas de la web (GSAP, Lenis y Three.js), el relieve y la foto aérea del IGN están en esta misma web: no se piden a otros servidores.</p>
<p>Puedes volver a ver el aviso desde «Preferencias de cookies», en el pie de cada página.</p>`,
  },
  accesibilidad: {
    titulo: 'Accesibilidad',
    h1: 'Declaración de accesibilidad',
    descripcion: 'Compromiso de accesibilidad de casadecasal.com (pautas WCAG 2.2, nivel AA), situación de cumplimiento y cómo avisarnos de una barrera de acceso.',
    cuerpo: `
<p>Casa de Casal quiere que todo el mundo pueda usar esta web. No está obligada por ley, porque es una empresa muy pequeña, pero se ha hecho siguiendo las Pautas de Accesibilidad para el Contenido Web (WCAG) 2.2, nivel AA.</p>
<h2>Situación de cumplimiento</h2>
<p>Por ahora se ha comprobado con herramientas automáticas. La revisión completa a mano, con teclado y lector de pantalla, aún no está hecha, así que puede quedar alguna barrera que no conozcamos.</p>
<p>La web se ha construido para poder usarse entera con el teclado y con lector de pantalla: contrastes de al menos 4,5:1, foco visible, textos alternativos en las fotos, formularios con etiquetas y animaciones que se desactivan si tu sistema pide reducir el movimiento. Las fotos de la portada se cambian también con las flechas del teclado, y el dibujo de la casa se recorre con el tabulador.</p>
<p>El buscador de reservas es un servicio de Mr Plan y su accesibilidad no depende de esta web. Si te cuesta usarlo, reserva por teléfono o WhatsApp al 698 148 323.</p>
<h2>Contacto</h2>
<p>Si encuentras una barrera, escribe a <a href="mailto:info@casadecasal.com">info@casadecasal.com</a> o llama al <a href="tel:+34698148323">698 148 323</a>. Te responderemos y te daremos la información en un formato accesible.</p>`,
  },
};

// cada legal: el comentario de datos (PD-5), los parciales comunes y su texto.
// Sin «menu»: ningún enlace del menú lleva aria-current. La página no tiene
// cortina, así que la cabecera se ve desde el principio (cortina-fuera).
const fuente = (slug, p) => `<!--pagina ${JSON.stringify({ titulo: `${p.titulo} · Casa de Casal`, descripcion: p.descripcion })}-->
<!DOCTYPE html>
<html lang="es" data-raiz="{{raiz}}" class="cortina-fuera">
<head>
<!-- @incluye head -->
<link rel="stylesheet" href="{{raiz}}css/legal.css">
</head>
<body>

<!-- @incluye cabecera -->

<main id="principal" class="legal">
  <header class="legal__cab oscura">
    <div class="env">
      <h1>${p.h1}</h1>
      ${NOTA(slug, p.h1)}
    </div>
  </header>
  <div class="legal__texto clara">
    <div class="env">
${p.cuerpo.trim()}
    </div>
  </div>
</main>

<!-- @incluye pie -->

<!-- @incluye cookies -->

<!-- @incluye scripts -->
</body>
</html>
`;

// spec 002 §3.3 y CA-13: que no salga una description que luego falle en las pruebas
const descripciones = new Set();
for (const [slug, p] of Object.entries(paginas)) {
  const n = [...p.descripcion].length;
  if (n < 110 || n > 155) throw new Error(`${slug}: la descripcion tiene ${n} caracteres (van de 110 a 155)`);
  if (/booking/i.test(p.descripcion) || /\d\s?(€|euros?)/i.test(p.descripcion)) throw new Error(`${slug}: la descripcion no lleva precios ni «Booking»`);
  if (descripciones.has(p.descripcion)) throw new Error(`${slug}: la descripcion se repite`);
  descripciones.add(p.descripcion);
}

const dir = path.join(RAIZ, 'paginas');
fs.mkdirSync(dir, { recursive: true });
for (const [slug, p] of Object.entries(paginas)) {
  fs.writeFileSync(path.join(dir, `${slug}.src.html`), fuente(slug, p));
  console.log(`paginas/${slug}.src.html`);
}
