/* DE UNA — prototipo interactivo, sin servidor ni pagos reales.
 * 1. Datos y almacenamiento local
 * 2. Componentes compartidos
 * 3. Vistas y navegación
 * 4. Interacciones, formularios y accesibilidad
 * Edita PRODUCTS para cambiar el catálogo. No se guardan contraseñas.
 */
'use strict';
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, character => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[character]));
const money = value => new Intl.NumberFormat('es-EC', {style:'currency', currency:'USD'}).format(value);
const STORAGE_KEY = 'deUnaInteractiveV2';
const CATEGORIES = ['Cerveza', 'Licores', 'Vino', 'Ron', 'Whisky', 'Otros'];
const PRODUCTS = [
  {id:0, name:'Whisky Old Reserve', category:'Whisky', size:'750 ml', price:32.90, stock:12, art:0, badge:'Favorito de la casa', notes:'Madera · vainilla · especias', description:'Una selección de carácter suave, con notas cálidas y un final equilibrado. Ideal para compartir una ocasión especial.', rating:'4.8'},
  {id:1, name:'Gin Botanical', category:'Licores', size:'700 ml', price:26.50, stock:8, art:1, badge:'Nuevo', notes:'Enebro · cítricos · hierbas', description:'Fresco y aromático, con un perfil botánico que combina con tónica, hielo y una rodaja de cítrico.', rating:'4.9'},
  {id:2, name:'Ron Reserva Especial', category:'Ron', size:'750 ml', price:21.90, oldPrice:25.90, stock:10, art:2, badge:'Precio especial', notes:'Caramelo · roble · cacao', description:'Un ron de perfil cálido y notas dulces. Disfrútalo lentamente y acompáñalo de buena conversación.', rating:'4.7'},
  {id:3, name:'Corona Extra', category:'Cerveza', size:'330 ml', price:2.50, stock:20, art:3, badge:'Para compartir', notes:'Ligera · refrescante · dorada', description:'Cerveza lager clara de 330 ml. Una selección ligera para servir bien fría.', rating:'4.8'},
  {id:4, name:'Vodka Pure', category:'Otros', size:'750 ml', price:18.50, stock:9, art:4, badge:'Versátil', notes:'Limpio · suave · neutro', description:'Una base de sabor limpio para tus combinaciones favoritas. Presentación de muestra sellada.', rating:'4.6'},
  {id:6, name:'Pilsener', category:'Cerveza', size:'330 ml', price:2, stock:20, art:3, badge:'', notes:'Lager · dorada', description:'Cerveza lager de sabor ligero.', rating:'4.7'},
  {id:7, name:'Heineken', category:'Cerveza', size:'330 ml', price:2.75, stock:20, art:1, badge:'', notes:'Lager · fresca', description:'Cerveza lager con un perfil fresco.', rating:'4.8'},
  {id:8, name:'Club', category:'Cerveza', size:'330 ml', price:2.25, stock:20, art:3, badge:'', notes:'Lager · suave', description:'Cerveza lager de perfil suave.', rating:'4.7'},
  {id:5, name:'Vino Tinto Selección', category:'Vino', size:'750 ml', price:16.90, oldPrice:19.90, stock:7, art:5, badge:'Precio especial', notes:'Frutos rojos · cuerpo medio', description:'Un tinto de perfil frutal y cuerpo medio. Una elección para acompañar la mesa y disfrutar sin prisa.', rating:'4.8'}
];
const SCREENS = {
  welcome:'Bienvenida', menu:'Menú de navegación', intro:'Cómo funciona', home:'Inicio', login:'Iniciar sesión', register:'Crear cuenta', recover:'Recuperar acceso',
  categories:'Categorías', catalog:'Catálogo', detail:'Detalle de producto', search:'Búsqueda y filtros', offers:'Promociones', favorites:'Favoritos',
  cart:'Bolsa de compra', address:'Datos de entrega', payment:'Método de pago', review:'Revisar pedido', confirm:'Confirmación', orders:'Historial de pedidos',
  tracking:'Seguimiento', profile:'Mi cuenta', edit:'Editar perfil', settings:'Configuración', notifications:'Notificaciones', help:'Ayuda'
};
const EMPTY_STATE = {
  cart:{}, favorites:[], user:{name:'Invitado', email:'', phone:''}, signedIn:false,
  preferences:{orders:true, offers:false}, readNotifications:false, coupon:'',
  checkout:{name:'', phone:'', city:'', street:'', reference:'', delivery:'delivery', payment:'cash', slot:'soon', note:''},
  orders:[], activeOrder:null
};
function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || typeof saved !== 'object') return structuredClone(EMPTY_STATE);
    return {...structuredClone(EMPTY_STATE), ...saved, checkout:{...EMPTY_STATE.checkout, ...saved.checkout}, preferences:{...EMPTY_STATE.preferences, ...saved.preferences}};
  } catch { return structuredClone(EMPTY_STATE); }
}
let state = readState();
let filters = {query:'', categories:[], max:50, sort:'featured', deals:false};
let detailId = 0;
let detailQuantity = 1;
let previousFocus = null;
let toastTimer;
let undoAction = null;
let recoverySent = false;
let adultConfirmed = false;
let lastView = '';
const productById = id => PRODUCTS.find(product => product.id === Number(id));
const currentPage = () => location.hash.slice(1).split('?')[0] || 'welcome';
function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { announce('El navegador no permite guardar datos. Puedes seguir usando esta sesión.'); }
  updateBadges();
}
const countItems = () => Object.values(state.cart).reduce((sum, quantity) => sum + Number(quantity), 0);
const cartProducts = () => PRODUCTS.filter(product => state.cart[product.id] > 0);
function totals() {
  const subtotal = cartProducts().reduce((sum, product) => sum + product.price * state.cart[product.id], 0);
  const discount = state.coupon === 'DEUNA10' ? Math.round(subtotal * 10) / 100 : 0;
  const shipping = subtotal > 0 && state.checkout.delivery !== 'pickup' ? 2.50 : 0;
  return {subtotal, discount, shipping, total:Math.round((subtotal - discount + shipping) * 100) / 100};
}
function announce(message) { $('#announcer').textContent = message; }
function updateBadges() {
  $('#count').textContent = countItems();
  $('.cart-trigger').setAttribute('aria-label', `Abrir bolsa, ${countItems()} productos`);
}
function toast(message, undo = null) {
  clearTimeout(toastTimer);
  undoAction = undo;
  $('#toast-root').innerHTML = `<div class="toast"><span>${escapeHTML(message)}</span>${undo ? '<button data-action="undo">Deshacer</button>' : ''}<button data-action="dismiss-toast" aria-label="Cerrar aviso">×</button></div>`;
  toastTimer = setTimeout(() => { $('#toast-root').innerHTML = ''; undoAction = null; }, undo ? 6500 : 3500);
}
const ICON_PATHS = {
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
  heart:'<path d="M20.8 4.6c-2.2-2.1-5.6-1.5-8.8 1.5C8.8 3.1 5.4 2.5 3.2 4.6c-3 3 .1 7.7 8.8 14.8 8.7-7.1 11.8-11.8 8.8-14.8Z"/>',
  user:'<circle cx="12" cy="7.5" r="3.5"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  bag:'<path d="M5 7h14l1 14H4L5 7Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  home:'<path d="m3 10 9-7 9 7v11h-7v-7h-4v7H3V10Z"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
  pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  filter:'<path d="M3 6h18M6 12h12M9 18h6"/>',
  bell:'<path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3Zm5 3h4"/>',
  bottle:'<path d="M10 3h4v6l3 4v8H7v-8l3-4V3Zm-3 12h10"/>',
  glass:'<path d="M5 3h14v5a7 7 0 0 1-14 0V3Zm7 12v6m-5 0h10"/>',
  star:'<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ICON_PATHS.bottle}</svg>`;
function hydrateIcons(root = document) { $$('[data-icon]', root).forEach(element => { element.innerHTML = icon(element.dataset.icon); }); }
const link = (label, page, secondary = false) => `<a class="btn ${secondary ? 'secondary' : ''}" href="#${page}">${escapeHTML(label)}${icon('arrow')}</a>`;
const button = (label, action, extra = '', secondary = false) => `<button class="btn ${secondary ? 'secondary' : ''}" data-action="${action}" ${extra}>${escapeHTML(label)}${icon('arrow')}</button>`;
const illustration = product => `<img class="product-illustration" src="assets/product-${product.art}.svg" alt="Ilustración de ${escapeHTML(product.name)}" loading="lazy">`;
function pageTitle(title, subtitle = '') {
  return `<button class="back" data-action="back">← Volver</button><div class="page-title"><div><span class="eyebrow">DE UNA / ${escapeHTML(title)}</span><h1>${escapeHTML(title)}</h1>${subtitle ? `<p>${escapeHTML(subtitle)}</p>` : ''}</div><span class="pill">PROTOTIPO · +18</span></div>`;
}
function emptyView(title, description, destination = 'catalog', label = 'Explorar catálogo') {
  return `<div class="panel empty"><div class="empty-icon">${icon('bag')}</div><h2>${escapeHTML(title)}</h2><p>${escapeHTML(description)}</p>${link(label, destination)}</div>`;
}
function quantityControl(product, quantity, context = 'cart') {
  return `<div class="quantity-control" aria-label="Cantidad de ${escapeHTML(product.name)}"><button data-action="quantity" data-id="${product.id}" data-context="${context}" data-delta="-1" aria-label="Quitar una unidad de ${escapeHTML(product.name)}" ${context === 'detail' && quantity <= 1 ? 'disabled' : ''}>−</button><output aria-label="Cantidad">${quantity}</output><button data-action="quantity" data-id="${product.id}" data-context="${context}" data-delta="1" aria-label="Añadir una unidad de ${escapeHTML(product.name)}" ${quantity >= product.stock ? 'disabled' : ''}>+</button></div>`;
}
function productCards(products) {
  return `<div class="products">${products.map(product => `<article class="product">
    <span class="tag">${escapeHTML(product.badge)}</span><button class="fav ${state.favorites.includes(product.id) ? 'is-saved' : ''}" data-action="favorite" data-id="${product.id}" aria-label="Guardar ${escapeHTML(product.name)}" aria-pressed="${state.favorites.includes(product.id)}">${icon('heart')}</button>
    <button class="product-art" data-action="quick-view" data-id="${product.id}" aria-label="Vista rápida de ${escapeHTML(product.name)}">${illustration(product)}<span class="quick-label">Vista rápida ${icon('arrow')}</span></button>
    <div class="product-info"><p>${escapeHTML(product.category)} · ${escapeHTML(product.size)}</p><a href="#detail?id=${product.id}"><h3>${escapeHTML(product.name)}</h3></a><div class="product-rating">${icon('star')} ${product.rating} <span>Selección de muestra</span></div><div class="price"><div>${money(product.price)} ${product.oldPrice ? `<s>${money(product.oldPrice)}</s>` : ''}</div><button class="add" data-action="add" data-id="${product.id}" aria-label="Agregar ${escapeHTML(product.name)} a la bolsa">+</button></div></div></article>`).join('')}</div>`;
}
function categoryCards() {
  return `<div class="cats">${CATEGORIES.map((category, index) => `<button class="cat" data-action="choose-category" data-category="${category}"><span>${currentPage() === 'categories' ? illustration(PRODUCTS.find(item => item.category === category)) : icon(index === 2 ? 'glass' : 'bottle')}</span><b>${category}</b><small>Explorar selección →</small></button>`).join('')}</div>`;
}
function summary({withCoupon = false, target = 'summary'} = {}) {
  const {subtotal, discount, shipping, total} = totals();
  return `<div class="order-summary" id="${target}"><h3>Tu resumen</h3><div class="row"><span>Productos (${countItems()})</span><b>${money(subtotal)}</b></div>${discount ? `<div class="row saving"><span>Descuento DEUNA10</span><b>−${money(discount)}</b></div>` : ''}<div class="row"><span>${state.checkout.delivery === 'pickup' ? 'Retiro en tienda' : 'Entrega a domicilio'}</span><b>${shipping ? money(shipping) : 'Sin costo'}</b></div><div class="row total-row"><b>Total</b><strong>${money(total)}</strong></div>${withCoupon ? `<form data-form="coupon" class="coupon-form"><label for="coupon">¿Tienes un código?</label><div class="inline-input"><input id="coupon" name="coupon" value="${escapeHTML(state.coupon)}" placeholder="Prueba DEUNA10" ${state.coupon ? 'readonly' : ''}><button class="iconbtn" ${state.coupon ? 'type="button" data-action="remove-coupon"' : 'type="submit"'}>${state.coupon ? 'Quitar' : 'Aplicar'}</button></div><small id="coupon-feedback" role="status">${state.coupon ? 'Código aplicado: 10% de descuento.' : 'DEUNA10: 10% en este pedido de prueba.'}</small></form>` : ''}<p class="micro-copy">Pedido de demostración. No se realiza ningún cobro.</p></div>`;
}
function cartLines() {
  return cartProducts().map(product => `<article class="cart-line"><a href="#detail?id=${product.id}" class="cart-image">${illustration(product)}</a><div class="cart-line-info"><a href="#detail?id=${product.id}"><h3>${escapeHTML(product.name)}</h3></a><p>${escapeHTML(product.size)} · ${money(product.price)} / unidad</p>${quantityControl(product, state.cart[product.id])}</div><div class="cart-line-end"><strong>${money(product.price * state.cart[product.id])}</strong><button class="text-button" data-action="remove-item" data-id="${product.id}" aria-label="Eliminar ${escapeHTML(product.name)}">${icon('trash')} Eliminar</button></div></article>`).join('');
}
function stepper(active) {
  return `<nav class="checkout-steps" aria-label="Pasos del pedido">${[['address','Entrega'],['payment','Pago'],['review','Revisión']].map(([page,label], index) => `<a href="#${page}" ${active === index ? 'aria-current="step"' : ''}><span>${index + 1}</span>${label}</a>`).join('')}</nav>`;
}
function inputField(name, label, type = 'text', {required = true, autocomplete = '', value = state.checkout[name] || '', placeholder = label, extra = ''} = {}) {
  return `<label class="field-label" for="${name}">${label}${required ? ' <span aria-hidden="true">*</span>' : ''}<input id="${name}" name="${name}" type="${type}" value="${escapeHTML(value)}" placeholder="${escapeHTML(placeholder)}" ${required ? 'required' : ''} ${autocomplete ? `autocomplete="${autocomplete}"` : ''} ${extra}></label>`;
}
function catalogProducts() {
  const normalized = filters.query.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  let matches = PRODUCTS.filter(product => (!filters.categories.length || filters.categories.includes(product.category)) && product.price <= filters.max && (!(filters.deals || currentPage() === 'offers') || product.oldPrice) && `${product.name} ${product.category} ${product.notes}`.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(normalized));
  if (filters.sort === 'low') matches.sort((a,b) => a.price - b.price);
  if (filters.sort === 'high') matches.sort((a,b) => b.price - a.price);
  if (filters.sort === 'rating') matches.sort((a,b) => Number(b.rating) - Number(a.rating));
  return matches;
}
function catalogResults() {
  const matches = catalogProducts();
  return `<div class="results-top"><p role="status">${matches.length} ${matches.length === 1 ? 'producto encontrado' : 'productos encontrados'}</p><label class="sort-label">Ordenar <select name="sort" aria-label="Ordenar productos"><option value="featured" ${filters.sort === 'featured' ? 'selected' : ''}>Destacados</option><option value="low" ${filters.sort === 'low' ? 'selected' : ''}>Menor precio</option><option value="high" ${filters.sort === 'high' ? 'selected' : ''}>Mayor precio</option><option value="rating" ${filters.sort === 'rating' ? 'selected' : ''}>Mejor valoración</option></select></label></div>${matches.length ? productCards(matches) : `<div class="panel empty"><h2>No encontramos esa combinación</h2><p>Prueba otro nombre, amplía el precio o elimina algunos filtros.</p>${button('Limpiar filtros', 'clear-filters')}</div>`}`;
}
function catalogView(page) {
  const offersOnly = page === 'offers';
  const heading = page === 'catalog' && filters.categories.length === 1 ? filters.categories[0] === 'Cerveza' ? 'Cervezas' : filters.categories[0] : page === 'search' ? 'Encuentra tu próxima elección' : page === 'offers' ? 'Un buen plan. Mejor precio.' : 'Elige lo que va contigo';
  return `${pageTitle(heading, 'Busca, combina categorías y encuentra tu bebida en segundos.')}<form class="live-search" data-form="search">${icon('search')}<input type="search" name="query" value="${escapeHTML(filters.query)}" aria-label="Buscar productos" placeholder="Busca whisky, gin, vino…" autocomplete="off"><kbd>⌘ K</kbd><button class="text-button" type="button" data-action="clear-query" aria-label="Limpiar búsqueda">×</button></form><div class="catalog-layout"><details class="mobile-filter-sheet"><summary>${icon('filter')} Filtros <span>Precio y categorías</span></summary><aside class="filters-panel" aria-label="Filtros"><div class="filters-title"><h3>${icon('filter')} Filtros</h3><button class="text-button" data-action="clear-filters">Limpiar</button></div><fieldset><legend>Categorías</legend>${CATEGORIES.map(category => `<label class="check filter-check"><input type="checkbox" name="category" value="${category}" ${filters.categories.includes(category) ? 'checked' : ''}>${category}<small>${PRODUCTS.filter(product => product.category === category).length}</small></label>`).join('')}</fieldset><fieldset><legend>Precio máximo</legend><output id="price-label">${money(filters.max)}</output><input type="range" name="max" min="10" max="50" step="1" value="${filters.max}" aria-label="Precio máximo"><div class="range-ends"><span>$10</span><span>$50</span></div></fieldset><label class="check"><input type="checkbox" name="deals" ${filters.deals || offersOnly ? 'checked' : ''} ${offersOnly ? 'disabled' : ''}>Solo promociones</label><p class="micro-copy">Combina varios filtros a la vez.</p></aside></details><section id="catalog-results" aria-label="Resultados del catálogo">${catalogResults()}</section></div>`;
}
function homeView() {
  return `<div class="mobile-greeting"><div><span class="eyebrow">BIENVENIDO A DE UNA</span><h1>¿Cuál es el plan${state.user.name !== 'Invitado' ? ', '+escapeHTML(state.user.name.split(' ')[0]) : ''}?</h1></div><a class="favorite-entry" href="#favorites" aria-label="Mis favoritos">${icon('heart')}</a></div>
  <a class="mobile-location" href="#address">${icon('pin')}<span><small>ENTREGAR EN</small><b>${escapeHTML(state.checkout.street || 'Elige tu dirección')}</b></span>${icon('arrow')}</a>
  <a class="mobile-search" href="#search">${icon('search')}<span>¿Qué estás buscando?</span><span class="search-shortcut">Buscar</span></a>
  <section class="mobile-hero"><div><span class="eyebrow">LA LLAVE DE UN BUEN PLAN</span><h2>Promociones<br>de la semana</h2><p>Encuentra la selección que va contigo.</p>${link('Ver promociones','offers')}</div><div class="mobile-hero-art">${illustration(PRODUCTS[1])}<span class="hero-stamp">SELECCIÓN<br>DE LA CASA</span></div></section>
  <section class="mobile-categories"><div class="sectionHead"><h2>Explora por categoría</h2><a href="#categories">Ver todas →</a></div>${categoryCards()}</section>
  <section><div class="sectionHead"><div><span class="eyebrow">LOS QUE NUNCA FALLAN</span><h2>Favoritos de la casa</h2></div><a href="#catalog">Ver todo →</a></div>${productCards(PRODUCTS.slice(0,4))}</section>
  <section class="mobile-deal"><div><span class="eyebrow">UN EXTRA PARA TU PLAN</span><h2>Tu primer 10%.</h2><p>Aplica DEUNA10 en tu bolsa.</p></div>${button('Copiar código','copy-coupon')}</section>
  <a class="mobile-order-link" href="#orders"><span>${icon('bag')} Mis pedidos</span>${icon('arrow')}</a>
  <p class="app-note">Prototipo de app · Sin compras ni cobros reales · +18</p>`;
}
function productDetailView() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const product = productById(params.get('id') ?? detailId) || PRODUCTS[0];
  detailId = product.id;
  return `${pageTitle('La selección está en los detalles')}<div class="grid2 detail-grid"><div class="panel detail-art">${illustration(product)}<span class="art-caption">Imagen ilustrativa del catálogo</span></div><div class="detail-copy"><span class="eyebrow">${product.category} · ${product.size}</span><h1>${product.name}</h1><div class="product-rating">${icon('star')} ${product.rating} <span>Valoración de muestra</span></div><p>${product.description}</p><div class="flavor-notes">${product.notes.split(' · ').map(note => `<span>${note}</span>`).join('')}</div><div class="detail-price">${money(product.price)} ${product.oldPrice ? `<s>${money(product.oldPrice)}</s>` : ''}</div><span class="in-stock">● Disponible · ${product.stock} unidades</span><div class="detail-actions">${quantityControl(product, detailQuantity, 'detail')}${button('Agregar a la bolsa', 'add-detail', `data-id="${product.id}"`)}</div><button class="text-button detail-fav" data-action="favorite" data-id="${product.id}" aria-pressed="${state.favorites.includes(product.id)}">${icon('heart')} ${state.favorites.includes(product.id) ? 'Guardado en favoritos' : 'Guardar en favoritos'}</button><details class="info-detail" open><summary>Entrega y retiro</summary><p>Simula una entrega a domicilio por $2,50 o elige retirar en tienda sin costo. No se genera un envío real.</p></details><details class="info-detail"><summary>Consumo responsable</summary><p>Producto exclusivo para mayores de 18 años. En una entrega real se verificaría la identificación.</p></details></div></div><div class="sectionHead"><h2>También va con tu plan</h2></div>${productCards(PRODUCTS.filter(other => other.id !== product.id).slice(0,4))}`;
}
function cartView() {
  if (!countItems()) return `${pageTitle('Tu bolsa')}${emptyView('Aquí empieza tu próximo plan', 'Agrega una bebida del catálogo. Podrás cambiar las cantidades antes de continuar.')}`;
  return `${pageTitle('Tu bolsa', 'Ajusta las cantidades y comprueba tu total antes de continuar.')}<div class="grid2"><div class="panel cart-lines">${cartLines()}<a class="text-button" href="#catalog">← Seguir explorando</a></div><aside class="panel sticky-summary">${summary({withCoupon:true})}${link('Continuar con el envío', 'address')}</aside></div>`;
}
function addressView() {
  const pickup = state.checkout.delivery === 'pickup';
  return `${pageTitle('¿Cómo lo recibes?')}${stepper(0)}<div class="grid2"><form class="panel checkout-form" data-form="address"><h2>Datos de entrega</h2><p>Usa datos de prueba para recorrer el prototipo.</p><div class="choice-grid"><label class="choice-card"><input type="radio" name="delivery" value="delivery" ${!pickup ? 'checked' : ''}>${icon('pin')}<strong>A domicilio</strong><small>$2,50 por envío</small></label><label class="choice-card"><input type="radio" name="delivery" value="pickup" ${pickup ? 'checked' : ''}>${icon('bag')}<strong>Retiro en tienda</strong><small>Sin costo</small></label></div><div class="form-grid">${inputField('name','Nombre de quien recibe','text',{autocomplete:'name'})}${inputField('phone','Teléfono','tel',{autocomplete:'tel',extra:'pattern="[0-9+ ()-]{7,18}" title="Ingresa de 7 a 18 números o símbolos de teléfono."'})}</div><div id="delivery-fields" ${pickup ? 'hidden' : ''}><div class="form-grid">${inputField('city','Ciudad','text',{required:!pickup})}${inputField('street','Calle y número','text',{required:!pickup,autocomplete:'street-address'})}</div>${inputField('reference','Referencia','text',{required:false})}</div><div class="pickup-info" ${!pickup ? 'hidden' : ''}>${icon('pin')} Punto de retiro de demostración — DE UNA Licorería. La ubicación se confirmaría en una app real.</div><label class="field-label" for="slot">¿Cuándo?<select id="slot" name="slot"><option value="soon" ${state.checkout.slot === 'soon' ? 'selected' : ''}>Lo antes posible · 30–45 min (ejemplo)</option><option value="evening" ${state.checkout.slot === 'evening' ? 'selected' : ''}>Hoy, de 18:00 a 19:00 (ejemplo)</option></select></label><label class="field-label" for="note">Nota para tu pedido <small>Opcional</small><textarea id="note" name="note" rows="3" maxlength="180" placeholder="Una indicación para tu entrega…">${escapeHTML(state.checkout.note)}</textarea></label><button type="submit" class="btn">Guardar y continuar ${icon('arrow')}</button></form><aside class="panel sticky-summary" id="checkout-summary">${summary()}</aside></div>`;
}
function paymentView() {
  if (!countItems()) return `${pageTitle('Método de pago')}${emptyView('Primero, elige tu selección', 'Tu bolsa está vacía. Agrega productos para probar el proceso de compra.')}`;
  return `${pageTitle('Elige cómo pagar')}${stepper(1)}<div class="grid2"><form class="panel checkout-form" data-form="payment"><span class="eyebrow">TODO ES UNA SIMULACIÓN</span><h2>Sin datos bancarios</h2><p>Prueba las opciones. No se hará ningún cobro.</p><div class="payment-options"><label class="choice-card"><input type="radio" name="payment" value="cash" ${state.checkout.payment === 'cash' ? 'checked' : ''}><strong>Efectivo al recibir</strong><small>Pagas cuando recibas tu pedido.</small></label><label class="choice-card"><input type="radio" name="payment" value="terminal" ${state.checkout.payment === 'terminal' ? 'checked' : ''}><strong>Tarjeta al recibir</strong><small>Simula el pago con un terminal físico.</small></label></div><label class="check consent"><input required type="checkbox" name="adult" ${adultConfirmed ? 'checked' : ''}> Confirmo que quien recibe es mayor de 18 años.</label><p class="micro-copy">Las contraseñas y los datos de tarjeta no se almacenan ni se solicitan para comprar.</p><div class="form-actions"><a class="text-button" href="#address">← Editar entrega</a><button class="btn" type="submit">Revisar pedido ${icon('arrow')}</button></div></form><aside class="panel sticky-summary">${summary()}</aside></div>`;
}
function reviewView() {
  if (!countItems()) return `${pageTitle('Revisar pedido')}${emptyView('Todavía no hay productos', 'Arma tu bolsa antes de confirmar un pedido.')}`;
  const address = state.checkout;
  const ready = address.name && address.phone && (address.delivery === 'pickup' || (address.city && address.street));
  return `${pageTitle('Una última mirada')}${stepper(2)}<div class="grid2"><div class="panel"><div class="sectionHead compact"><h2>Tu pedido</h2><a href="#cart">Editar bolsa →</a></div>${cartProducts().map(product => `<div class="row review-line"><span>${state.cart[product.id]} × ${product.name}</span><b>${money(product.price * state.cart[product.id])}</b></div>`).join('')}<div class="review-box"><div class="sectionHead compact"><h3>${address.delivery === 'pickup' ? 'Retiro en tienda' : 'Dirección de entrega'}</h3><a href="#address">Editar →</a></div><p>${escapeHTML(address.name || 'Faltan datos de entrega')}<br>${escapeHTML(address.delivery === 'pickup' ? 'Punto de retiro DE UNA (demostración)' : `${address.street}, ${address.city}`)}<br>${escapeHTML(address.phone)}</p>${address.note ? `<p>Nota: ${escapeHTML(address.note)}</p>` : ''}</div><div class="row"><span>Forma de pago</span><b>${address.payment === 'cash' ? 'Efectivo al recibir' : 'Tarjeta al recibir'}</b><a href="#payment">Editar →</a></div></div><aside class="panel sticky-summary">${summary()}${!ready ? link('Completar datos de entrega','address') : !adultConfirmed ? link('Completar el paso de pago','payment') : button('Confirmar pedido de prueba','place-order')}<p class="micro-copy">Se creará un pedido local de demostración. No se enviará a una tienda.</p></aside></div>`;
}
function activeOrder() { return state.orders.find(order => order.id === state.activeOrder) || state.orders[0]; }
function confirmView() {
  const order = activeOrder();
  if (!order) return `${pageTitle('Confirmación')}${emptyView('Tu próximo pedido empieza en el catálogo', 'Aquí aparecerá la confirmación cuando completes el proceso.')}`;
  return `<div class="panel empty confirmation"><span class="success-ring">${icon('check')}</span><span class="eyebrow">PEDIDO DE PRUEBA CONFIRMADO</span><h1>¡El plan está en marcha!</h1><p>Pedido ${escapeHTML(order.id)} · ${money(order.totals.total)}<br>Guardamos tu selección y los datos de entrega en este navegador.</p><div class="confirm-data"><span>${order.address.delivery === 'pickup' ? 'Retiro en tienda' : 'Entrega a domicilio'}</span><span>${order.items.reduce((sum,item)=>sum+item.quantity,0)} productos</span><span>Sin cobro real</span></div><div class="center-actions">${link('Seguir mi pedido','tracking')}${link('Volver al inicio','home',true)}</div></div>`;
}
const ORDER_STAGES = ['Confirmado', 'En preparación', 'En camino', 'Entregado'];
function ordersView() {
  return `${pageTitle('Mis pedidos', 'Tus pedidos de demostración permanecen guardados en este navegador.')}${state.orders.length ? `<div class="orders-list">${state.orders.map(order => `<article class="panel"><div class="sectionHead compact"><div><span class="eyebrow">${escapeHTML(order.date)}</span><h2>${escapeHTML(order.id)}</h2></div><span class="status-pill">${ORDER_STAGES[order.stage]}</span></div><p>${order.items.map(item => `${item.quantity} × ${productById(item.id)?.name || 'Producto'}`).join(' · ')}</p><div class="row"><strong>${money(order.totals.total)}</strong><div class="form-actions">${button('Ver seguimiento','select-order',`data-order="${order.id}"`,true)}${button('Volver a pedir','reorder',`data-order="${order.id}"`)}</div></div></article>`).join('')}</div>` : emptyView('Todavía no tienes pedidos', 'Completa una compra simulada y consulta aquí el detalle y el seguimiento.')}`;
}
function trackingView() {
  const order = activeOrder();
  if (!order) return `${pageTitle('Sigue tu pedido')}${emptyView('Aquí verás el recorrido de tu pedido', 'Completa el proceso de compra para activar el seguimiento.')}`;
  return `${pageTitle('Tu plan, paso a paso')}<div class="grid2"><div class="panel"><span class="eyebrow">${order.id} · SIMULACIÓN</span><h2 class="tracking-heading">${ORDER_STAGES[order.stage]}</h2><p>Usa el botón para avanzar el estado de este pedido de prueba.</p><ol class="timeline">${ORDER_STAGES.map((stage,index) => `<li class="${index <= order.stage ? 'completed' : ''}" ${index === order.stage ? 'aria-current="step"' : ''}><span>${index < order.stage ? icon('check') : index + 1}</span><div><h3>${stage}</h3><p>${index < order.stage ? 'Completado' : index === order.stage ? 'Estado actual' : 'Pendiente'}</p></div></li>`).join('')}</ol>${order.stage < 3 ? button('Simular siguiente estado','advance-order') : `<div class="delivery-done">${icon('check')} ¡Entrega de prueba completada!</div>`}</div><aside class="panel"><h3>Detalle de entrega</h3><p>${escapeHTML(order.address.name)}<br>${escapeHTML(order.address.delivery === 'pickup' ? 'Retiro en tienda de demostración' : `${order.address.street}, ${order.address.city}`)}</p><div class="row"><span>Total del pedido</span><b>${money(order.totals.total)}</b></div><p>Este seguimiento no está conectado a repartidores reales.</p>${link('Ver mis pedidos','orders',true)}</aside></div>`;
}
function authView(page) {
  if (page === 'recover') return `<div class="panel form"><a href="#login" class="text-button">← Iniciar sesión</a><span class="eyebrow">RECUPERAR ACCESO</span><h1>Vuelve al plan.</h1>${recoverySent ? `<div class="inline-success">${icon('check')} Solicitud de demostración completada.</div><p>En una aplicación real recibirías un enlace de recuperación. Este prototipo no envía correos.</p>${link('Volver al ingreso','login')}` : `<p>Ingresa un correo de prueba para simular la recuperación.</p><form data-form="recover">${inputField('email','Correo electrónico','email',{value:'',autocomplete:'email'})}<button class="btn" type="submit">Simular recuperación ${icon('arrow')}</button></form>`}</div>`;
  const registration = page === 'register';
  return `<div class="panel form"><span class="eyebrow">${registration ? 'BIENVENIDO A DE UNA' : 'QUÉ BUENO VERTE'}</span><h1>${registration ? 'Únete al plan.' : 'Tu cuenta, de una.'}</h1><p>Acceso de demostración. No uses una contraseña real.</p><form data-form="${page}">${registration ? inputField('name','Nombre completo','text',{value:'',autocomplete:'name'}) : ''}${inputField('email','Correo electrónico','email',{value:state.user.email,autocomplete:'email'})}<div class="password-field">${inputField('password','Contraseña de prueba','password',{value:'',extra:'minlength="6"'})}<button class="text-button" type="button" data-action="show-password" aria-label="Mostrar contraseña de prueba">Mostrar</button></div>${registration ? `${inputField('passwordConfirm','Repite la contraseña','password',{value:'',extra:'minlength="6"'})}<label class="check"><input type="checkbox" required name="adult"> Soy mayor de 18 años.</label>` : '<a class="text-button" href="#recover">¿Olvidaste tu contraseña?</a>'}<p class="form-error" id="auth-error" role="alert"></p><button class="btn" type="submit">${registration ? 'Crear cuenta de prueba' : 'Entrar al prototipo'} ${icon('arrow')}</button></form><p>${registration ? '¿Ya tienes cuenta?' : '¿Primera vez aquí?'} <a href="#${registration ? 'login' : 'register'}">${registration ? 'Inicia sesión' : 'Crea tu cuenta'} →</a></p><a class="text-button" href="#home">Continuar como invitado →</a></div>`;
}
function profileView() {
  return `${pageTitle('Mi cuenta')}<div class="grid2"><div class="panel"><div class="avatar">${escapeHTML(state.user.name.charAt(0).toUpperCase())}</div><h2>${escapeHTML(state.user.name)}</h2><p>${escapeHTML(state.user.email || 'Explora y compra de prueba como invitado.')}</p><span class="pill">${state.signedIn ? 'SESIÓN DE PRUEBA ACTIVA' : 'MODO INVITADO'}</span><div class="profile-actions">${link('Editar perfil','edit')}${state.signedIn ? button('Cerrar sesión','logout','',true) : link('Iniciar sesión','login',true)}</div></div><div class="panel profile-links">${[['Mis pedidos','orders','bag'],['Mis favoritos','favorites','heart'],['Notificaciones','notifications','bell'],['Dirección de entrega','address','pin'],['Configuración','settings','filter'],['Ayuda','help','user']].map(([label,page,glyph])=>`<a class="row" href="#${page}"><span>${icon(glyph)} ${label}</span>${icon('arrow')}</a>`).join('')}</div></div>`;
}
function editView() {
  return `${pageTitle('Tu perfil')}<form class="panel form" data-form="profile"><h2>Hazlo tuyo.</h2><p>Estos cambios se guardan solo en tu navegador.</p>${inputField('name','Nombre','text',{value:state.user.name,autocomplete:'name'})}${inputField('email','Correo electrónico','email',{value:state.user.email,autocomplete:'email'})}${inputField('phone','Teléfono','tel',{value:state.user.phone,required:false,autocomplete:'tel'})}<button class="btn" type="submit">Guardar perfil ${icon('check')}</button></form>`;
}
function notificationsView() {
  const order = activeOrder();
  return `${pageTitle('Notificaciones')}<div class="sectionHead compact"><p>${state.readNotifications ? 'Todas tus notificaciones están leídas.' : 'Tienes novedades por revisar.'}</p><button class="text-button" data-action="read-notifications">Marcar todas como leídas</button></div><div class="panel notifications ${state.readNotifications ? 'is-read' : ''}">${order ? `<a class="notification-row" href="#tracking"><span class="notice-icon">${icon('bag')}</span><div><span class="eyebrow">TU PEDIDO</span><h3>${ORDER_STAGES[order.stage]}</h3><p>${order.id} · Consulta el seguimiento de tu pedido de prueba.</p></div>${icon('arrow')}</a>` : ''}<a class="notification-row" href="#catalog"><span class="notice-icon">${icon('star')}</span><div><span class="eyebrow">BIENVENIDO</span><h3>Tu primer buen plan empieza aquí</h3><p>Explora el catálogo y usa DEUNA10 para probar tu descuento.</p></div>${icon('arrow')}</a></div>`;
}
function settingsView() {
  return `${pageTitle('A tu manera')}<div class="panel settings"><h2>Preferencias</h2><p>Activa o desactiva tus opciones. Se conservarán al volver.</p><label class="row switch-row"><span><b>Novedades de mis pedidos</b><small>Avisos locales dentro del prototipo</small></span><input class="switch" type="checkbox" name="order-notifications" ${state.preferences.orders ? 'checked' : ''}></label><label class="row switch-row"><span><b>Promociones y novedades</b><small>Preferencia de demostración, sin correos</small></span><input class="switch" type="checkbox" name="offer-notifications" ${state.preferences.offers ? 'checked' : ''}></label><a class="row" href="#recover">Recuperar acceso ${icon('arrow')}</a><a class="row" href="#help">Ayuda y consumo responsable ${icon('arrow')}</a></div>`;
}
function helpView() {
  return `${pageTitle('Estamos para ayudarte')}<div class="help-layout"><div class="panel"><h2>Preguntas frecuentes</h2>${[['¿Este sitio realiza compras reales?','No. Los productos, el acceso y los pedidos son una demostración académica. No se envían pedidos a una tienda ni se realizan cobros.'],['¿Cómo aplico el descuento?','Entra en tu bolsa y escribe DEUNA10 en el campo de código. Verás un descuento del 10% sobre el subtotal de productos.'],['¿Cómo sigo mi pedido?','Completa la entrega, selecciona un método de pago y confirma el pedido de prueba. Después, entra en Mis pedidos y abre su seguimiento.'],['¿Dónde se guardan mis cambios?','En el almacenamiento local de este navegador. Si cambias de navegador o borras sus datos, no aparecerán en el otro dispositivo.'],['¿Puedo comprar siendo menor de edad?','La aplicación está dirigida exclusivamente a mayores de 18 años. En una entrega real se verificaría la identificación.']].map(([question,answer])=>`<details class="info-detail"><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div><aside class="panel"><span class="eyebrow">PRUÉBALO DE PRINCIPIO A FIN</span><h2>Un recorrido, de una.</h2><p>Catálogo → Bolsa → Entrega → Pago → Revisión → Confirmación → Seguimiento.</p>${link('Empezar por el catálogo','catalog')}</aside></div>`;
}
function render({scroll = true} = {}) {
  const page = currentPage();
  let content;
  if (page === 'menu') content = `${pageTitle('Menú')}<div class="panel profile-links">${[['Mi perfil','profile','user'],['Inicio','home','home'],['Categorías','categories','grid'],['Promociones','offers','star'],['Mis pedidos','orders','bag'],['Notificaciones','notifications','bell'],['Configuración','settings','filter'],['Ayuda','help','user']].map(([label,route,glyph])=>`<a class="row" href="#${route}"><span>${icon(glyph)} ${label}</span>${icon('arrow')}</a>`).join('')}</div><button class="text-button" data-action="screen-map">Ver las 25 pantallas</button>`;
  else if (page === 'home') content = homeView();
  else if (['catalog','search','offers'].includes(page)) content = catalogView(page);
  else if (page === 'categories') content = `${pageTitle('Una bebida para cada plan')}${categoryCards()}<div class="panel category-intro"><h2>Tu selección, a tu ritmo.</h2><p>Abre una categoría para empezar. En el catálogo puedes combinar varias, ordenar y ajustar el precio máximo.</p>${link('Ver todos los productos','catalog')}</div>`;
  else if (page === 'favorites') content = `${pageTitle('Tus favoritos', 'Guarda lo que te gusta con el corazón y vuelve cuando quieras.')}${state.favorites.length ? productCards(PRODUCTS.filter(product=>state.favorites.includes(product.id))) : emptyView('Dale corazón a tu selección', 'Los productos que guardes aparecerán aquí, incluso después de cerrar el navegador.')}`;
  else if (page === 'detail') content = productDetailView();
  else if (page === 'cart') content = cartView();
  else if (page === 'address') content = addressView();
  else if (page === 'payment') content = paymentView();
  else if (page === 'review') content = reviewView();
  else if (page === 'confirm') content = confirmView();
  else if (page === 'orders') content = ordersView();
  else if (page === 'tracking') content = trackingView();
  else if (['login','register','recover'].includes(page)) content = authView(page);
  else if (page === 'profile') content = profileView();
  else if (page === 'edit') content = editView();
  else if (page === 'settings') content = settingsView();
  else if (page === 'notifications') content = notificationsView();
  else if (page === 'welcome') content = `<section class="panel empty welcome"><img class="welcome-logo" src="assets/logo-referencia.png" alt="DE UNA Licorería"><span class="eyebrow">BIENVENIDO A DE UNA</span><h1>La llave de un buen plan.</h1><p>Un prototipo creado para explorar, elegir y probar.<br>Experiencia dirigida a mayores de 18 años.</p><div class="center-actions">${link('Comenzar','intro')}${link('Iniciar sesión','login',true)}</div></section>`;
  else if (page === 'intro') content = `${pageTitle('Compra fácil y rápida')}<div class="form-actions">${link('Siguiente','login')}<a class="text-button" href="#home">Omitir</a></div><div class="intro-grid">${[['01','Elige tu selección','Busca por nombre, filtra categorías y mira los detalles antes de decidir.','catalog'],['02','Arma tu bolsa','Cambia cantidades, prueba un descuento y elige entrega o retiro.','cart'],['03','Sigue tu pedido','Confirma el pedido de prueba y avanza su estado hasta la entrega.','orders']].map(([number,title,description,destination])=>`<article class="panel"><span class="intro-number">${number}</span><h2>${title}</h2><p>${description}</p>${link('Explorar',''+destination,true)}</article>`).join('')}</div>`;
  else content = helpView();
  document.body.dataset.screen = page;
  $('#app').innerHTML = `<div class="${page !== lastView ? 'animate' : ''}">${content}</div>`;
  $$('nav a[href^="#"]').forEach(anchor => {
    const active = anchor.hash === `#${page}`;
    anchor.classList.toggle('active', active);
    if (active) anchor.setAttribute('aria-current','page'); else anchor.removeAttribute('aria-current');
  });
  updateBadges();
  hydrateIcons();
  document.title = `DE UNA App — ${SCREENS[page] || 'Inicio'}`;
  if (scroll) window.scrollTo({top:0, behavior:'instant'});
  if (page !== lastView) announce(`Pantalla: ${SCREENS[page] || 'Inicio'}`);
  lastView = page;
}
function navigate(page) {
  if (location.hash === `#${page}`) render(); else location.hash = page;
}
function updateCatalogResults() {
  const result = $('#catalog-results');
  if (!result) return;
  result.innerHTML = catalogResults();
  $('#price-label').textContent = money(filters.max);
  announce(`${catalogProducts().length} productos encontrados`);
}
function addToCart(id, quantity = 1, {open = false} = {}) {
  const product = productById(id);
  if (!product) return;
  const existing = Number(state.cart[product.id] || 0);
  if (existing + quantity > product.stock) { toast(`Hay un máximo de ${product.stock} unidades de este producto.`); return; }
  state.cart[product.id] = existing + quantity;
  persist();
  if (open) openDrawer(); else {
    toast(`${product.name} agregado a tu bolsa.`);
    if ($('#cart-drawer')) refreshDrawer();
  }
}
function changeQuantity(id, delta) {
  const product = productById(id);
  if (!product) return;
  const quantity = Number(state.cart[product.id] || 0) + delta;
  if (quantity > product.stock) { toast('Alcanzaste el stock disponible de muestra.'); return; }
  if (quantity <= 0) { removeItem(id); return; }
  state.cart[product.id] = quantity;
  persist();
  refreshCartSurfaces();
}
function removeItem(id) {
  const quantity = state.cart[id];
  delete state.cart[id];
  persist();
  refreshCartSurfaces();
  toast('Producto eliminado de tu bolsa.', () => { state.cart[id] = quantity; persist(); refreshCartSurfaces(); });
}
function refreshCartSurfaces() {
  if ($('#cart-drawer')) refreshDrawer();
  if (['cart','review'].includes(currentPage())) render({scroll:false});
}
function toggleFavorite(id) {
  id = Number(id);
  if (!productById(id)) return;
  const saved = !state.favorites.includes(id);
  state.favorites = saved ? [...state.favorites,id] : state.favorites.filter(value=>value!==id);
  persist();
  $$(`[data-action="favorite"][data-id="${id}"]`).forEach(element => {
    element.setAttribute('aria-pressed',String(saved));
    element.classList.toggle('is-saved',saved);
    if (element.classList.contains('detail-fav')) element.innerHTML = `${icon('heart')} ${saved ? 'Guardado en favoritos' : 'Guardar en favoritos'}`;
  });
  if (currentPage() === 'favorites') render({scroll:false});
  toast(saved ? 'Guardado en tus favoritos.' : 'Quitado de favoritos.');
}
function showOverlay(content, {drawer = false, label = 'Ventana de diálogo'} = {}) {
  if (!$('#overlay-root').firstElementChild) previousFocus = document.activeElement;
  $('#overlay-root').innerHTML = `<div class="overlay ${drawer ? 'drawer-overlay' : ''}" data-backdrop><section role="dialog" aria-modal="true" aria-label="${escapeHTML(label)}" class="${drawer ? 'cart-drawer' : 'modal-panel'}" tabindex="-1">${content}</section></div>`;
  document.body.classList.add('overlay-open');
  $('section[role="dialog"]', $('#overlay-root')).focus();
}
function closeOverlay({restoreFocus = true} = {}) {
  $('#overlay-root').innerHTML = '';
  document.body.classList.remove('overlay-open');
  if (restoreFocus && previousFocus?.isConnected) previousFocus.focus();
}
function drawerContent() {
  return `<div class="drawer-heading"><div><span class="eyebrow">TU SELECCIÓN</span><h2>Tu bolsa <span>(${countItems()})</span></h2></div><button class="iconbtn" data-action="close-overlay" aria-label="Cerrar bolsa">${icon('close')}</button></div><div class="drawer-body">${countItems() ? cartLines() : `<div class="empty"><div class="empty-icon">${icon('bag')}</div><h3>Tu próxima elección te espera</h3><p>Explora el catálogo y agrega tus favoritos.</p>${link('Ver promociones','offers')}</div>`}</div>${countItems() ? `<div class="drawer-footer"><div class="row"><span>Total estimado</span><strong>${money(totals().total)}</strong></div>${link('Ver bolsa y aplicar descuento','cart')}<a class="text-button" href="#address">Continuar con el envío →</a></div>` : ''}`;
}
function openDrawer() { showOverlay(drawerContent(), {drawer:true,label:'Bolsa de compra'}); $('section[role="dialog"]').id = 'cart-drawer'; }
function refreshDrawer() { if ($('#cart-drawer')) $('#cart-drawer').innerHTML = drawerContent(); }
function quickView(id) {
  const product = productById(id);
  if (!product) return;
  showOverlay(`<div class="modal-top"><span class="eyebrow">VISTA RÁPIDA</span><button class="iconbtn" data-action="close-overlay" aria-label="Cerrar vista rápida">${icon('close')}</button></div><div class="quick-grid"><div class="quick-art">${illustration(product)}</div><div><span class="eyebrow">${product.category} · ${product.size}</span><h2>${product.name}</h2><p>${product.description}</p><div class="detail-price">${money(product.price)}</div>${button('Agregar a la bolsa','quick-add',`data-id="${id}"`)}<a class="text-button" href="#detail?id=${id}">Ver todos los detalles →</a></div></div>`, {label:`Vista rápida de ${product.name}`});
}
function screenMap() {
  showOverlay(`<div class="modal-top"><div><span class="eyebrow">PROTOTIPO INTERACTIVO</span><h2>25 pantallas. Un recorrido.</h2></div><button class="iconbtn" data-action="close-overlay" aria-label="Cerrar mapa de pantallas">${icon('close')}</button></div><p>Prueba las funciones desde cualquier pantalla. Tus productos y formularios se conservan al navegar.</p><div class="mapgrid">${Object.entries(SCREENS).map(([page,title],index)=>`<a href="#${page}"><small>${String(index+1).padStart(2,'0')}</small>${title} →</a>`).join('')}</div>`, {label:'Mapa de las 25 pantallas'});
}
function saveCheckout(form) {
  for (const [name,value] of new FormData(form).entries()) {
    if (Object.hasOwn(state.checkout,name)) state.checkout[name] = String(value).trim();
  }
  persist();
}
function switchDelivery(method, form) {
  state.checkout.delivery = method;
  $('#delivery-fields').hidden = method === 'pickup';
  $('.pickup-info').hidden = method !== 'pickup';
  ['city','street'].forEach(name => form.elements[name].required = method !== 'pickup');
  persist();
  $('#checkout-summary').innerHTML = summary();
}
function placeOrder() {
  if (!adultConfirmed) { navigate('payment'); toast('Completa el paso de pago antes de confirmar.'); return; }
  if (!countItems()) { navigate('cart'); return; }
  const address = state.checkout;
  if (!address.name || !address.phone || (address.delivery !== 'pickup' && (!address.city || !address.street))) { toast('Completa tus datos de entrega.'); navigate('address'); return; }
  const order = {
    id:`DU-${String(Date.now()).slice(-7)}`,
    date:new Date().toLocaleString('es-EC',{dateStyle:'medium',timeStyle:'short'}),
    items:cartProducts().map(product=>({id:product.id,quantity:state.cart[product.id],price:product.price})),
    address:{...address}, totals:totals(), coupon:state.coupon, stage:0
  };
  state.orders.unshift(order);
  state.activeOrder = order.id;
  state.cart = {};
  adultConfirmed = false;
  state.coupon = '';
  state.readNotifications = false;
  persist();
  navigate('confirm');
}
function reorder(id) {
  const order = state.orders.find(order=>order.id===id);
  if (!order) return;
  for (const item of order.items) {
    const product = productById(item.id);
    if (product) state.cart[item.id] = Math.min(product.stock,(state.cart[item.id] || 0) + item.quantity);
  }
  persist();
  navigate('cart');
  toast('Agregamos la selección anterior a tu bolsa.');
}
/* Delegación de eventos: funciona también con tarjetas y ventanas recién creadas. */
document.addEventListener('click', async event => {
  const anchor = event.target.closest('a[href^="#"]');
  if (anchor) {
    if (anchor.classList.contains('skip-link')) { event.preventDefault(); $('#app').focus(); return; }
    if (anchor.getAttribute('href') === location.hash) { closeOverlay({restoreFocus:false}); render(); }
    else closeOverlay({restoreFocus:false});
    if (anchor.getAttribute('href') === '#catalog' && !['catalog','search','offers'].includes(currentPage())) filters.deals = false;
    return;
  }
  if (event.target.matches('[data-backdrop]')) { closeOverlay(); return; }
  const element = event.target.closest('[data-action]');
  if (!element || element.disabled) return;
  const {action,id,context,delta} = element.dataset;
  if (action === 'drawer') openDrawer();
  else if (action === 'close-overlay') closeOverlay();
  else if (action === 'screen-map') screenMap();
  else if (action === 'quick-view') quickView(id);
  else if (action === 'quick-add') { closeOverlay({restoreFocus:false}); addToCart(id,1,{open:true}); }
  else if (action === 'add') addToCart(id);
  else if (action === 'add-detail') addToCart(id,detailQuantity,{open:true});
  else if (action === 'favorite') toggleFavorite(id);
  else if (action === 'quantity') {
    if (context === 'detail') { detailQuantity = Math.max(1,Math.min(productById(id).stock,detailQuantity+Number(delta))); $('.detail-actions .quantity-control').outerHTML = quantityControl(productById(id),detailQuantity,'detail'); }
    else changeQuantity(id,Number(delta));
  }
  else if (action === 'remove-item') removeItem(id);
  else if (action === 'undo') { undoAction?.(); $('#toast-root').innerHTML = ''; undoAction = null; }
  else if (action === 'dismiss-toast') $('#toast-root').innerHTML = '';
  else if (action === 'back') { if (history.length > 1 && lastView !== 'home') history.back(); else navigate('home'); }
  else if (action === 'choose-category') { filters = {...filters,query:'',categories:[element.dataset.category],deals:false,max:50}; navigate('catalog'); }
  else if (action === 'clear-filters') { filters = {query:'',categories:[],max:50,sort:'featured',deals:false}; if(currentPage()==='offers') navigate('catalog'); else render({scroll:false}); }
  else if (action === 'clear-query') { filters.query = ''; const input = $('[name="query"]'); input.value = ''; input.focus(); updateCatalogResults(); }
  else if (action === 'remove-coupon') { state.coupon = ''; persist(); render({scroll:false}); toast('Descuento retirado.'); }
  else if (action === 'copy-coupon') {
    try { await navigator.clipboard.writeText('DEUNA10'); toast('Código DEUNA10 copiado. Aplícalo en tu bolsa.'); }
    catch { toast('Tu código: DEUNA10. Escríbelo en la bolsa.'); }
  }
  else if (action === 'place-order') placeOrder();
  else if (action === 'select-order') { state.activeOrder = element.dataset.order; persist(); navigate('tracking'); }
  else if (action === 'reorder') reorder(element.dataset.order);
  else if (action === 'advance-order') { const order = activeOrder(); if (order && order.stage < 3) { order.stage++; state.readNotifications = false; persist(); render({scroll:false}); toast(`Pedido de prueba: ${ORDER_STAGES[order.stage]}.`); } }
  else if (action === 'read-notifications') { state.readNotifications = true; persist(); render({scroll:false}); toast('Notificaciones marcadas como leídas.'); }
  else if (action === 'show-password') { const input = $('#password'); const visible = input.type === 'password'; input.type = visible ? 'text' : 'password'; element.textContent = visible ? 'Ocultar' : 'Mostrar'; element.setAttribute('aria-label',visible?'Ocultar contraseña de prueba':'Mostrar contraseña de prueba'); }
  else if (action === 'logout') { state.signedIn = false; persist(); navigate('login'); toast('Sesión de prueba cerrada. Tu bolsa sigue guardada.'); }
});
document.addEventListener('input', event => {
  const element = event.target;
  if (element.name === 'query') { filters.query = element.value; updateCatalogResults(); }
  if (element.name === 'max') { filters.max = Number(element.value); updateCatalogResults(); }
  if (element.closest('[data-form="address"]')) saveCheckout(element.form);
});
document.addEventListener('change', event => {
  const element = event.target;
  if (element.name === 'category') { filters.categories = $$('[name="category"]:checked').map(input=>input.value); updateCatalogResults(); }
  if (element.name === 'sort') { filters.sort = element.value; updateCatalogResults(); }
  if (element.name === 'deals') { filters.deals = element.checked; updateCatalogResults(); }
  if (element.name === 'delivery') switchDelivery(element.value, element.form);
  if (element.name === 'payment') { state.checkout.payment = element.value; persist(); }
  if (element.name === 'order-notifications') { state.preferences.orders = element.checked; persist(); toast('Preferencia guardada.'); }
  if (element.name === 'offer-notifications') { state.preferences.offers = element.checked; persist(); toast('Preferencia guardada.'); }
});
document.addEventListener('submit', event => {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  if (kind === 'search') updateCatalogResults();
  else if (kind === 'coupon') {
    if (String(data.coupon).trim().toUpperCase() !== 'DEUNA10') { $('#coupon-feedback').textContent = 'Ese código no es válido. Prueba DEUNA10.'; $('#coupon-feedback').classList.add('form-error'); return; }
    state.coupon = 'DEUNA10'; persist(); render({scroll:false}); toast('Aplicamos un 10% de descuento a tus productos.');
  }
  else if (kind === 'address') { saveCheckout(form); if (!countItems()) { navigate('catalog'); toast('Dirección guardada. Ahora elige tu selección.'); } else navigate('payment'); }
  else if (kind === 'payment') { adultConfirmed = data.adult === 'on'; state.checkout.payment = data.payment; persist(); navigate('review'); }
  else if (kind === 'login' || kind === 'register') {
    if (kind === 'register' && data.password !== data.passwordConfirm) { $('#auth-error').textContent = 'Las contraseñas no coinciden. Revisa ambos campos.'; return; }
    state.signedIn = true;
    state.user.email = data.email.trim();
    state.user.name = kind === 'register' ? data.name.trim() : (state.user.name === 'Invitado' ? data.email.split('@')[0] : state.user.name);
    persist(); navigate('profile'); toast(kind === 'register' ? 'Cuenta de prueba creada. No guardamos tu contraseña.' : 'Sesión de demostración iniciada.');
  }
  else if (kind === 'recover') { recoverySent = true; render({scroll:false}); }
  else if (kind === 'profile') { state.user = {name:data.name.trim(), email:data.email.trim(), phone:data.phone.trim()}; persist(); navigate('profile'); toast('Tu perfil se actualizó.'); }
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); if (!['catalog','search','offers'].includes(currentPage())) { navigate('search'); requestAnimationFrame(()=>$('[name="query"]')?.focus()); } else $('[name="query"]').focus(); }
  const dialog = $('[role="dialog"]');
  if (!dialog) return;
  if (event.key === 'Escape') { event.preventDefault(); closeOverlay(); }
  if (event.key === 'Tab') {
    const controls = $$('a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex="0"]',dialog).filter(element=>element.getClientRects().length);
    const first = controls[0], last = controls.at(-1);
    if (!first) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || document.activeElement === dialog)) { event.preventDefault(); first.focus(); }
  }
});
window.addEventListener('hashchange', () => { closeOverlay({restoreFocus:false}); detailQuantity = 1; render(); });
render();
