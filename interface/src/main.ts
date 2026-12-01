import { createApp } from 'vue'
import App from './App.vue'

// Polices embarquées (pas de requête vers Google) : seulement l'alphabet latin et les graisses utilisées.
import '@fontsource/oxanium/latin-400.css'
import '@fontsource/oxanium/latin-500.css'
import '@fontsource/oxanium/latin-600.css'
import '@fontsource/chakra-petch/latin-400.css'
import '@fontsource/chakra-petch/latin-500.css'
import '@fontsource/chakra-petch/latin-600.css'
import './styles/base.scss'

// Page ouverte avant une nouvelle version de l'interface : les morceaux chargés à la demande (Mining computer,
// encart Craft…) ont changé de nom et les anciens n'existent plus → la vue resterait vide. On recharge la page,
// une seule fois par minute (pas de boucle si le fichier manque vraiment).
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('scc-reloaded') ?? 0)
  if (Date.now() - last < 60_000) return
  e.preventDefault()
  sessionStorage.setItem('scc-reloaded', String(Date.now()))
  location.reload()
})

createApp(App).mount('#app')
