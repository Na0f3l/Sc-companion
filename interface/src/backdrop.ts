// Fermeture d'une fenêtre (<dialog> modal) par clic sur le fond : seulement un VRAI clic dehors.
// Un glisser commencé dans la fenêtre (sélection de texte dans un champ…) et relâché dehors produit aussi un
// « click » sur le <dialog> : on vérifie donc que l'appui a commencé sur le fond, lui aussi.
let downTarget: EventTarget | null = null
window.addEventListener('pointerdown', (e) => (downTarget = e.target), { capture: true, passive: true })

/** Ce clic est-il un clic sur le fond de cette fenêtre (appui ET relâchement dehors) ? */
export const backdropClick = (e: MouseEvent, dlg: HTMLDialogElement | undefined | null): boolean => !!dlg && e.target === dlg && downTarget === dlg
