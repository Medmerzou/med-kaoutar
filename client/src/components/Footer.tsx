import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="mt-8 pb-6 text-center text-xs opacity-60">
      <Link to="/conditions" className="underline">Conditions d'utilisation</Link>
      {' · '}
      <Link to="/confidentialite" className="underline">Confidentialité</Link>
      <p className="mt-1">Aucun compte, aucune donnée personnelle. Les photos sont supprimées après 24 h.</p>
    </footer>
  );
}
