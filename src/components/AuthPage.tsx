import { useState } from 'react';
import type { User, StoredUser } from '../types';
import { ADMIN_EMAILS } from '../types';
import { hashPwd, verifyPwd, uid } from '../utils/fmt';
import { getUsers, saveUser, saveSession } from '../utils/store-supabase';

interface Props {
  onAuth: (u: User) => void;
}

export default function AuthPage({ onAuth }: Props) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pwd, setPwd] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  const doLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setLoading(true);
    try {
      const users = await getUsers();
      const found = users.find(
        u => u.email.toLowerCase() === email.toLowerCase() && verifyPwd(pwd, u.passwordHash)
      );
      if (found) {
        // Traiter tous les utilisateurs comme administrateurs
        const role: User['role'] = 'admin';
        const u: User = {
          id: found.id,
          email: found.email,
          name: found.name,
          createdAt: found.createdAt,
          role,
        };
        saveSession(u);
        onAuth(u);
      } else {
        setErr('Email ou mot de passe incorrect');
      }
    } catch (error: any) {
  console.error('Auth error:', error);
  setErr(`${error?.message || 'Erreur inconnue'}`);
}
    setLoading(false);
  };

  const doRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!name.trim()) { setErr('Veuillez saisir votre nom'); return; }
    if (pwd.length < 6) { setErr('Mot de passe : 6 caractères minimum'); return; }
    if (pwd !== pwd2) { setErr('Les mots de passe ne correspondent pas'); return; }

    setLoading(true);
    try {
      const users = await getUsers();
      if (users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
        setErr('Cet email est déjà utilisé');
        setLoading(false);
        return;
      }
      // Tous les utilisateurs créés deviennent administrateurs
      const role: User['role'] = 'admin';
      const nu: StoredUser = {
        id: uid(),
        email,
        name,
        createdAt: new Date().toISOString(),
        passwordHash: hashPwd(pwd),
        role,
      };
      await saveUser(nu);
      const u: User = { id: nu.id, email: nu.email, name: nu.name, createdAt: nu.createdAt, role };
      saveSession(u);
      onAuth(u);
    } catch (error: any) {
  console.error('Firestore error:', error);

  setErr(`${error.code}: ${error.message}`);
}
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-800 via-blue-900 to-indigo-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-white/10 rounded-2xl mb-4 backdrop-blur">
            <span className="text-4xl">🏭</span>
          </div>
          <h1 className="text-3xl font-bold text-white">MRP</h1>
          <p className="text-blue-200 mt-1">Gestion du Surstock Semi-Fini Plastique</p>
        </div>

        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          <div className="flex border-b border-gray-100">
            <button
              onClick={() => { setTab('login'); setErr(''); }}
              className={`flex-1 py-4 text-sm font-semibold transition-colors ${tab==='login' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-50'}`}
            >
              Se connecter
            </button>
            <button
              onClick={() => { setTab('register'); setErr(''); }}
              className={`flex-1 py-4 text-sm font-semibold transition-colors ${tab==='register' ? 'bg-blue-600 text-white' : 'text-gray-500 hover:bg-gray-50'}`}
            >
              Créer un compte
            </button>
          </div>

          <div className="p-8">
            {err && (
              <div className="mb-4 px-4 py-3 bg-red-50 border border-red-200 text-red-600 rounded-lg text-sm">
                ⚠️ {err}
              </div>
            )}

            {tab === 'login' ? (
              <form onSubmit={doLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="INSERER VOTRE MAIL"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mot de passe</label>
                  <input
                    type="password"
                    value={pwd}
                    onChange={e => setPwd(e.target.value)}
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="••••••••"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-semibold transition-colors disabled:opacity-50"
                >
                  {loading ? 'Connexion…' : 'Se connecter →'}
                </button>
              </form>
            ) : (
              <form onSubmit={doRegister} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Nom complet</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => setName(e.target.value)}
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="INSERER VOTRE NOM COMPLET"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="INSERER VOTRE MAIL"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Mot de passe</label>
                  <input
                    type="password"
                    value={pwd}
                    onChange={e => setPwd(e.target.value)}
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="6 caractères minimum"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Confirmer</label>
                  <input
                    type="password"
                    value={pwd2}
                    onChange={e => setPwd2(e.target.value)}
                    required
                    className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    placeholder="••••••••"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-xl font-semibold transition-colors disabled:opacity-50"
                >
                  {loading ? '⏳ Création…' : 'Créer mon compte →'}
                </button>
              </form>
            )}

            <p className="text-center text-xs text-gray-400 mt-6">
              🔒 Données privées • Espace partagé cloud
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
