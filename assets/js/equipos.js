(() => {
  const root = document.querySelector('#features.tm-gear')
  if (!root) return
  const products = [
    {
      id: 'lamina', guide: '/laminas-seguridad/', word: 'PROTEGE', title: ['Lámina de', 'seguridad'], name: 'Lámina de seguridad',
      category: 'Protección de cristales',
      benefits: ['Ayuda a mantener unido el vidrio si se rompe', 'Reduce la dispersión de fragmentos', 'Cubre ventanas y lunetas'],
      description: 'La lámina se adhiere al cristal y ayuda a retener los fragmentos en caso de rotura.',
      includes: ['4 ventanas laterales', 'Parabrisas trasero y lunetas'], photo: 'lamina-rollo',
      alt: 'Rollo de lámina de seguridad automotriz transparente', tag: 'Seguridad en cada trayecto'
    },
    {
      id: 'biometrico', guide: '/inmovilizador-biometrico/', word: 'SOLO TÚ', title: ['Seguridad', 'biométrica'], name: 'Biométrico',
      category: 'Tu huella hace la diferencia',
      benefits: ['Autoriza el arranque con tu huella', 'La llave por sí sola no basta', 'Sin códigos que recordar'],
      description: 'El lector reconoce tu huella y habilita el arranque mediante un cortacorriente.',
      includes: ['Lector de huella digital', 'Inmovilizador biométrico Aiotec EN-14'], photo: 'biometrico-caja',
      alt: 'Caja del inmovilizador biométrico Aiotec EN-14', tag: 'La seguridad está en tus manos'
    },
    {
      id: 'chip', guide: '/antiportonazo-chip-presencia/', word: 'CONTIGO', title: ['Inmovilizador', 'con chip'], name: 'Inmovilizador con chip de presencia',
      category: 'Chip de presencia',
      benefits: ['Reconoce el chip que llevas contigo', 'Funciona sin ingresar claves', 'Protección adicional ante un portonazo'],
      description: 'El inmovilizador detecta la presencia del chip. Llevarlo separado de las llaves añade una barrera si alguien se las lleva.',
      includes: ['Chip de presencia', 'Sistema inmovilizador antiportonazo'], photo: 'antiportonazo-caja',
      alt: 'Caja del antiportonazo IoTec Electronic con chip de presencia', tag: 'Pequeño chip. Gran tranquilidad.'
    },
    {
      id: 'gps', guide: '/gps-vehicular/', word: 'CONECTA', title: ['GPS', 'autogestionable'], name: 'GPS autogestionable',
      category: 'Tu vehículo, siempre conectado',
      benefits: ['Ubica tu vehículo desde el celular', 'Recibe alertas en tiempo real', 'Un año de plataforma y datos incluidos'],
      description: 'Consulta en el mapa dónde está tu vehículo y sigue sus movimientos desde tu celular.',
      includes: ['Dispositivo GPS 4G', 'Acceso a la plataforma por un año', 'Plan de datos por un año'],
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
  const choices = [...root.querySelectorAll('.gear-controls button')]
  const progress = get('.gear-track span').animate(
    [{transform: 'scaleX(0)'}, {transform: 'scaleX(1)'}], 7000
  )
  progress.pause()
  progress.onfinish = () => show(index + 1)
  let reading = false

  function schedule() {
    if (visible && !paused && !reading && !document.hidden && !dialog.open)
      progress.play()
    else progress.pause()
  }
  function renderList(selector, entries) {
    get(selector).replaceChildren(...entries.map(text => {
      const li = document.createElement('li')
      li.textContent = text
      return li
    }))
  }
  function show(next) {
    index = (next + products.length) % products.length
    const item = products[index]
    root.dataset.service = item.id
    get('.gear-backdrop text').textContent = item.word
    get('.gear-info h3').replaceChildren(item.title[0], document.createElement('br'), item.title[1])
    get('.gear-category').textContent = item.category
    renderList('.gear-benefits', item.benefits)
    get('.gear-tag span').textContent = item.tag
    choices.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)))
    progress.currentTime = 0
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
  choices.forEach((button, i) => {
    button.onclick = () => {
      pause(true)
      if (index !== i) show(i)
    }
  })
  play.onclick = () => pause(!paused)
  root.addEventListener('keydown', event => {
    if (dialog.open || !['ArrowLeft','ArrowRight'].includes(event.key)) return
    event.preventDefault()
    move(event.key === 'ArrowLeft' ? -1 : 1)
    if (choices.includes(event.target)) choices[index].focus({preventScroll: true})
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
    get('#gear-dialog-title').textContent = item.name
    get('dialog p').textContent = item.description
    renderList('dialog ul', item.includes)
    get('.gear-guide').href = item.guide
    get('.gear-chat').href = 'https://wa.me/56956100303?text=' + encodeURIComponent('Hola, TecniMaster. Quiero cotizar ' + item.name + '. Mi vehículo es: ')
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
