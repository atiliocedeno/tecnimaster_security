(() => {
  const root = document.querySelector('#features.tm-gear')
  if (!root) return
  const products = [
    {
      id: 'lamina', word: 'PROTEGE.', title: ['Lámina de', 'seguridad'], name: 'Lámina de seguridad',
      category: 'Protección de cristales', price: '$90.000', from: true,
      payment: 'Protección para tus cristales', description: 'Incluye 4 ventanas, parabrisas trasero y lunetas.',
      includes: ['4 ventanas', 'Parabrisas trasero', 'Lunetas'], photo: 'lamina-rollo',
      alt: 'Rollo de lámina de seguridad automotriz transparente', tag: 'Seguridad en cada trayecto'
    },
    {
      id: 'biometrico', word: 'SOLO TÚ.', title: ['Seguridad', 'biométrica'], name: 'Biométrico',
      category: 'Tu huella hace la diferencia', price: '$100.000', from: true,
      payment: 'Pago único', description: 'Una forma personal de proteger lo que te mueve.',
      includes: ['Sistema biométrico', 'Desde $100.000 CLP', 'Pago único'], photo: 'biometrico-caja',
      alt: 'Caja del inmovilizador biométrico Aiotec EN-14', tag: 'La seguridad está en tus manos'
    },
    {
      id: 'chip', word: 'CONTIGO.', title: ['Inmovilizador', 'con chip'], name: 'Inmovilizador con chip de presencia',
      category: 'Chip de presencia', price: '$50.000', from: true,
      payment: 'Pago único', description: 'Protección con chip de presencia para tu vehículo.',
      includes: ['Inmovilizador con chip de presencia', 'Desde $50.000 CLP', 'Pago único'], photo: 'antiportonazo-caja',
      alt: 'Caja del antiportonazo IoTec Electronic con chip de presencia', tag: 'Pequeño chip. Gran tranquilidad.'
    },
    {
      id: 'gps', word: 'CONECTA.', title: ['GPS', 'autogestionable'], name: 'GPS autogestionable',
      category: 'Tu vehículo, siempre conectado', price: '$100.000', from: false,
      payment: 'Pago único por todo un año', description: 'Incluye plataforma autogestionable y plan de datos.',
      includes: ['GPS', 'Un año de plataforma autogestionable', 'Un año de plan de datos', 'Pago único de $100.000 CLP'],
      photo: 'gps-app-phone', alt: 'Teléfono con el mapa y los controles de la plataforma GPS de TecniMaster',
      tag: 'Un año de conexión incluido'
    }
  ]
  const get = selector => root.querySelector(selector)
  const visual = get('.gear-visual')
  const dialog = get('dialog')
  const play = get('.gear-play')
  const image = get('.gear-visual img')
  let index = 3
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches
  let visible = false
  let timer
  let reading = false

  function schedule() {
    clearTimeout(timer)
    if (visible && !paused && !reading && !document.hidden && !dialog.open)
      timer = setTimeout(() => show(index + 1), 7000)
  }
  function show(next) {
    index = (next + products.length) % products.length
    const item = products[index]
    root.dataset.service = item.id
    get('.gear-backdrop text').textContent = item.word
    get('.gear-info h3').replaceChildren(item.title[0], document.createElement('br'), item.title[1])
    get('.gear-category').textContent = item.category
    get('.gear-price span').textContent = item.from ? 'Desde' : 'Valor anual'
    get('.gear-price strong').textContent = item.price
    get('.gear-payment').textContent = item.payment
    get('.gear-desc').textContent = item.description
    get('.gear-tag span').textContent = item.tag
    get('.gear-count b').textContent = String(index + 1).padStart(2, '0')
    image.src = 'assets/img/equipos/' + item.photo + '.webp'
    image.alt = item.alt
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const el of [visual, get('.gear-backdrop'), get('.gear-info')])
        el.animate([{opacity: 0, translate: '0 22px'}, {opacity: 1, translate: '0 0'}], {duration: 550, easing: 'ease-out'})
    }
    schedule()
  }
  function pause(value) {
    paused = value
    root.classList.toggle('gear-paused', paused)
    get('.gear-info').setAttribute('aria-live', paused ? 'polite' : 'off')
    play.setAttribute('aria-label', paused ? 'Reproducir presentación' : 'Pausar presentación')
    play.firstElementChild.className = paused ? 'bi bi-play-fill' : 'bi bi-pause-fill'
    schedule()
  }
  function move(step) {
    pause(true)
    show(index + step)
  }
  root.querySelectorAll('[data-move]').forEach(btn => btn.onclick = () => move(Number(btn.dataset.move)))
  play.onclick = () => pause(!paused)
  root.addEventListener('keydown', event => {
    if (dialog.open || !['ArrowLeft','ArrowRight'].includes(event.key)) return
    event.preventDefault()
    move(event.key === 'ArrowLeft' ? -1 : 1)
  })
  let start
  visual.addEventListener('touchstart', e => { start = e.touches[0] }, {passive:true})
  visual.addEventListener('touchend', e => {
    if (!start) return
    const dx = e.changedTouches[0].clientX - start.clientX
    const dy = e.changedTouches[0].clientY - start.clientY
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1)
    start = null
  }, {passive:true})
  get('.gear-more').onclick = () => {
    const item = products[index]
    const price = (item.from ? 'Desde ' : '') + item.price + ' CLP'
    get('#gear-dialog-title').textContent = item.name
    get('dialog strong').textContent = price
    get('dialog p').textContent = item.description
    get('dialog ul').replaceChildren(...item.includes.map(text => {
      const li = document.createElement('li')
      li.textContent = text
      return li
    }))
    get('.gear-chat').href = 'https://wa.me/56956100303?text=' + encodeURIComponent('Hola, TecniMaster. Quiero cotizar ' + item.name + ' (' + price + '). Mi vehículo es: ')
    dialog.showModal()
    schedule()
  }
  get('.gear-close').onclick = () => dialog.close()
  dialog.addEventListener('close', schedule)
  dialog.onclick = e => {
    const rect = dialog.getBoundingClientRect()
    if (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) dialog.close()
  }
  get('.gear-info').onpointerenter = e => { reading = e.pointerType === 'mouse'; schedule() }
  get('.gear-info').onpointerleave = () => { reading = false; schedule() }
  root.addEventListener('focusin', e => { if (e.target.matches(':focus-visible') && e.target !== play) pause(true) })
  document.addEventListener('visibilitychange', schedule)
  pause(paused)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.3
    schedule()
  }, {threshold:[0,0.3]}).observe(root)
  if (location.hash === '#gps') root.scrollIntoView()
})()
