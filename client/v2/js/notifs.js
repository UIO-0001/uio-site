// Les notifications de cet appareil (Push API) : l'app du patron (Paramètres) et « Mon horaire » (Compte).
// appel(chemin, corps) : l'envoi au serveur de l'app ; racine : /portal/centre/notifications ou /portal/employe/notifications.
import { annoncer } from './ui.js';

const DEMO = 'demo-cet-appareil';
export const NOTIFS_ICI = 'fusion.notifs';       // « 1 » dans localStorage : activées sur cet appareil (app du patron)
export const notifsPossibles = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const inscription = () => Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
const b64uEnOctets = t => {
  const s = atob(String(t).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(t).length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function empreinte(adresse) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adresse));
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

// L'abonnement de cet appareil, s'il est parmi ceux que le serveur connaît (sinon null)
export async function abonnementIci(appareils, demo) {
  if (demo) return appareils.includes(DEMO) ? { demo: true } : null;
  if (!notifsPossibles) return null;
  try {
    const reg = await inscription();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return sub && appareils.includes(await empreinte(sub.endpoint)) ? sub : null;
  } catch (e) { return null; }
}

// Le bouton « Activer » ou « Désactiver » : ici = abonnementIci(…), cle = la clé publique du serveur
export async function basculerNotifs({ ici, cle, demo, appel, racine }) {
  if (ici) {
    await appel(racine + '/desactiver', { empreinte: demo ? DEMO : await empreinte(ici.endpoint) });
    if (!demo) try { await ici.unsubscribe(); } catch (e) { /* déjà retiré */ }
    annoncer('Notifications désactivées sur cet appareil.', { discret: true });
    return;
  }
  let abonnement = { endpoint: DEMO };
  if (!demo) {
    if (await Notification.requestPermission() !== 'granted') throw new Error('Les notifications sont bloquées pour ce site dans les réglages du navigateur.');
    const reg = await inscription();
    if (!reg) throw new Error('L’app n’est pas prête. Rechargez la page.');
    abonnement = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uEnOctets(cle) })).toJSON();
  }
  await appel(racine + '/activer', { abonnement });
  annoncer('Notifications activées sur cet appareil.');
}

// « Se déconnecter » : plus aucun avis de ce compte sur cet appareil, prêté ou vendu (3 s au plus, sans bloquer).
// Sans appel : le serveur a déjà coupé tous les appareils.
export async function couperNotifs({ appel = null, racine = '' } = {}) {
  try { localStorage.removeItem(NOTIFS_ICI); } catch (e) { /* stockage refusé */ }
  if (!notifsPossibles) return;
  const travail = (async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && await reg.pushManager.getSubscription();
    if (!sub) return;
    if (appel) try { await appel(racine + '/desactiver', { empreinte: await empreinte(sub.endpoint) }); } catch (e) { /* le service de push refusera l'adresse retirée */ }
    try { await sub.unsubscribe(); } catch (e) { /* déjà retiré */ }
  })().catch(() => {});
  await Promise.race([travail, new Promise(r => setTimeout(r, 3000))]);
}
