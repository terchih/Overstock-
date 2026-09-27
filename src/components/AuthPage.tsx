import { useState } from 'react';
import type { User, StoredUser } from '../types';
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

  const inputCls =
    'w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder:text-slate-400 ' +
    'transition-all focus:bg-white focus:outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10';

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(70% 60% at 50% -10%, rgba(37,99,235,0.25), transparent 70%)' }}
      />

      <div className="relative w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 shadow-2xl shadow-blue-900/50 mb-4">
            <span className="text-3xl">🏭</span>
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">MRP</h1>
          <p className="text-slate-400 text-sm mt-1.5">Planification industrielle multi-entités</p>
        </div>

        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden ring-1 ring-black/5">
          <div className="flex p-1.5 gap-1 bg-slate-100">
            {(['login', 'register'] as const).map(k => (
              <button
                key={k}
                onClick={() => { setTab(k); setErr(''); }}
                className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all ${
                  tab === k
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {k === 'login' ? 'Se connecter' : 'Créer un compte'}
              </button>
            ))}
          </div>

          <div className="p-8">
            {err && (
              <div className="mb-5 px-4 py-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm flex items-start gap-2">
                <span aria-hidden>⚠️</span>
                <span className="min-w-0 break-words">{err}</span>
              </div>
            )}

            {tab === 'login' ? (
              <form onSubmit={doLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Email</label>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                    className={inputCls} placeholder="vous@entreprise.com" autoComplete="email" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Mot de passe</label>
                  <input type="password" value={pwd} onChange={e => setPwd(e.target.value)} required
                    className={inputCls} placeholder="••••••••" autoComplete="current-password" />
                </div>
                <button type="submit" disabled={loading}
                  className="w-full mt-2 bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-xl font-semibold text-sm transition-all hover:shadow-lg hover:shadow-slate-900/20 disabled:opacity-50 disabled:cursor-not-allowed">
                  {loading ? 'Connexion…' : 'Se connecter'}
                </button>
              </form>
            ) : (
              <form onSubmit={doRegister} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Nom complet</label>
                  <input type="text" value={name} onChange={e => setName(e.target.value)} required
                    className={inputCls} placeholder="Votre nom" autoComplete="name" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Email</label>
                  <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
                    className={inputCls} placeholder="vous@entreprise.com" autoComplete="email" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Mot de passe</label>
                  <input type="password" value={pwd} onChange={e => setPwd(e.target.value)} required
                    className={inputCls} placeholder="6 caractères minimum" autoComplete="new-password" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Confirmer</label>
                  <input type="password" value={pwd2} onChange={e => setPwd2(e.target.value)} required
                    className={inputCls} placeholder="••••••••" autoComplete="new-password" />
                </div>
                <button type="submit" disabled={loading}
                  className="w-full mt-2 bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-xl font-semibold text-sm transition-all hover:shadow-lg hover:shadow-slate-900/20 disabled:opacity-50 disabled:cursor-not-allowed">
                  {loading ? 'Création…' : 'Créer mon compte'}
                </button>
              </form>
            )}

            <p className="text-center text-[11px] text-slate-400 mt-6">
              🔒 Espace privé · données synchronisées
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
