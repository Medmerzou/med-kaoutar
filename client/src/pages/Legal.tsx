import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <Link to="/" className="btn-ghost -ml-3 mb-2">← Accueil</Link>
      <article className="card space-y-4 p-6 leading-relaxed">
        <h1 className="text-2xl font-black">{title}</h1>
        {children}
      </article>
    </div>
  );
}

export function Terms() {
  return (
    <Page title="Conditions d'utilisation">
      <p>Med &amp; Kaoutar est un jeu de puzzle gratuit pour deux personnes, sans création de compte.</p>
      <h2 className="font-bold">Utilisation</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Une salle accueille au maximum deux joueurs, qui y accèdent grâce à un code ou un lien d'invitation.</li>
        <li>La communication se fait uniquement par émojis et messages prédéfinis : aucun texte libre n'est échangé.</li>
        <li>Tu ne dois téléverser que des images dont tu as le droit de te servir, et aucun contenu illégal, violent ou choquant.</li>
        <li>Les parties et les salles sont temporaires et peuvent être supprimées à tout moment (redémarrage du serveur, inactivité de 24 h).</li>
      </ul>
      <h2 className="font-bold">Responsabilité</h2>
      <p>Le service est fourni « tel quel », sans garantie de disponibilité. Chaque joueur reste responsable des images qu'il partage.</p>
    </Page>
  );
}

export function Privacy() {
  return (
    <Page title="Confidentialité">
      <h2 className="font-bold">Ce que nous ne collectons pas</h2>
      <p>Aucun compte, aucune adresse e-mail, aucun nom réel, aucun traceur publicitaire ni statistique.</p>
      <h2 className="font-bold">Ce qui est stocké</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Sur ton appareil</b> : ton pseudo, ton avatar, ta couleur, un identifiant aléatoire (pour revenir dans une partie), tes préférences (son, thème) et, si tu le choisis, tes photos dans « Mes images ». Tu peux tout effacer en vidant les données du site dans ton navigateur.</li>
        <li><b>Sur le serveur</b> : l'état de la salle (pseudos, positions des pièces) en mémoire uniquement, supprimé après 24 h d'inactivité.</li>
        <li><b>Photos téléversées</b> : compressées sur ton appareil avant l'envoi, accessibles uniquement via une adresse privée et aléatoire liée à la salle, et <b>supprimées automatiquement après 24 h</b>. Le créateur de la salle peut les supprimer à tout moment avec le bouton « Supprimer mon image ».</li>
      </ul>
      <h2 className="font-bold">Partage</h2>
      <p>Les photos et les messages ne sont visibles que par les deux joueurs de la salle. Rien n'est revendu ni transmis à des tiers.</p>
    </Page>
  );
}
