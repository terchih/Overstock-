import { useCallback, useEffect, useState } from 'react';
import type { Entite, Role, StoredUser, User } from '../../types';
import { ENTITES, ENTITE_META, allowedEntitesOf } from '../../types';
import { getUsers, updateUserEntites, updateUserRole } from '../../utils/store-supabase';

interface Props {
  /** Utilisateur connecté : sert à l'auto-protection (ne pas se verrouiller). */
  me: User;
}

type Draft = Record<string, { role: Role; entites: Entite[] }>;

const isSelf = (u: StoredUser, me: User) => u.email.toLowerCase() === me.email.toLowerCase();

/** Représentation des cases : 3 cochées = règle absente (toutes les entités). */
const draftOf = (u: StoredUser): { role: Role; entites: Entite[] } => ({
  role: u.role,
  entites: allowedEntitesOf(u),
});

export default function AccesTab({ me }: Props) {
  const [users, setUsers] = useState<StoredUser[]>([]);
  const [draft, setDraft] = useState<Draft>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const list = await getUsers();
    setUsers(list);
    setDraft(Object.fromEntries(list.map(u => [u.email.toLowerCase(), draftOf(u)])));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const d = (email: string) => draft[email.toLowerCase()];
  const patch = (email: string, p: Partial<{ role: Role; entites: Entite[] }>) =>
    setDraft(s => ({ ...s, [email.toLowerCase()]: { ...s[email.toLowerCase()], ...p } }));

  const toggle = (email: string, e: Entite) => {
    const cur = d(email).entites;
    patch(email, { entites: cur.includes(e) ? cur.filter(x => x !== e) : ENTITES.filter(x => cur.includes(x) || x === e) });
  };

  const dirty = (u: StoredUser) => {
    const cur = d(u.email);
    if (!cur) return false;
    if (cur.role !== u.role) return true;
    const saved = allowedEntitesOf(u);
    return cur.entites.length !== saved.length || cur.entites.some(x => !saved.includes(x));
  };

  const save = async (u: StoredUser) => {
    const cur = d(u.email);
    if (!cur) return;
    setBusy(u.email);
    setMsg(null);
    try {
      if (cur.role !== u.role) await updateUserRole(u.email, cur.role);
      await updateUserEntites(u.email, cur.entites);
      setMsg({ kind: 'ok', text: `Accès mis à jour pour ${u.name}.` });
      await load();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message || "Échec de l'enregistrement." });
    } finally {
      setBusy(null);
    }
  };

  const saveAll = async () => {
    const changed = users.filter(dirty);
    if (changed.length === 0) return;
    setBusy('*');
    setMsg(null);
    try {
      for (const u of changed) {
        const cur = d(u.email);
        if (cur.role !== u.role) await updateUserRole(u.email, cur.role);
        await updateUserEntites(u.email, cur.entites);
      }
      setMsg({ kind: 'ok', text: `${changed.length} utilisateur(s) mis à jour.` });
      await load();
    } catch (e: any) {
      setMsg({ kind: 'err', text: e?.message || 'Échec de l’enregistrement.' });
    } finally {
      setBusy(null);
    }
  };

  const pending = users.filter(dirty).length;
  const allChecked = (email: string) => ENTITES.every(e => d(email).entites.includes(e));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3 justify-between items-start">
        <div>
          <h2 className="text-lg font-bold text-gray-800">🔐 Accès par utilisateur</h2>
          <p className="text-sm text-gray-500 max-w-3xl">
            Choisissez les entités que chaque utilisateur peut voir. Un utilisateur sans
            restriction voit les trois ; un utilisateur sans case cochée n&apos;accède à aucune.
            Les modifications s&apos;appliquent à l&apos;utilisateur concerné <b>à sa prochaine
            reconnexion</b> (ou après un rechargement de la page).
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void load()}
            disabled={loading || busy !== null}
            className="px-4 py-2 bg-white border border-gray-200 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-50 disabled:opacity-40"
          >
            ⟳ Rafraîchir
          </button>
          <button
            onClick={saveAll}
            disabled={pending === 0 || busy !== null}
            className="px-4 py-2 bg-blue-600 text-white rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {busy === '*' ? 'Enregistrement…' : `Enregistrer${pending ? ` (${pending})` : ''}`}
          </button>
        </div>
      </div>

      {msg && (
        <div className={`px-4 py-3 rounded-xl text-sm font-medium ${msg.kind === 'ok' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-800 border border-red-200'}`}>
          {msg.text}
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left">
              <th className="px-4 py-3 font-semibold text-gray-600">Utilisateur</th>
              <th className="px-4 py-3 font-semibold text-gray-600 w-36">Rôle</th>
              <th className="px-4 py-3 font-semibold text-gray-600 text-center">Entités visibles</th>
              <th className="px-4 py-3 font-semibold text-gray-600 w-24 text-center">Raccourci</th>
              <th className="px-4 py-3 font-semibold text-gray-600 w-28 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">Chargement des utilisateurs…</td></tr>
            )}
            {!loading && users.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-10 text-center text-gray-400">Aucun utilisateur trouvé.</td></tr>
            )}
            {users.map(u => {
              const self = isSelf(u, me);
              const cur = d(u.email);
              const none = cur.entites.length === 0;
              return (
                <tr key={u.id} className={`border-b border-gray-50 last:border-0 ${dirty(u) ? 'bg-blue-50/40' : ''}`}>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-gray-800 flex items-center gap-2">
                      {u.name}
                      {self && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-bold">VOUS</span>}
                    </p>
                    <p className="text-xs text-gray-400">{u.email}</p>
                  </td>

                  <td className="px-4 py-3">
                    <select
                      value={cur.role}
                      disabled={self}
                      title={self ? "Vous ne pouvez pas modifier votre propre rôle" : undefined}
                      onChange={e => patch(u.email, { role: e.target.value as Role })}
                      className={`w-full px-2 py-1.5 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-2 ${
                        self ? 'border-gray-100 bg-gray-50 text-gray-400 cursor-not-allowed'
                          : cur.role === 'admin' ? 'border-amber-200 bg-amber-50 text-amber-800 focus:ring-amber-200'
                          : 'border-gray-200 bg-white text-gray-700 focus:ring-blue-200'
                      }`}
                    >
                      <option value="admin">Administrateur</option>
                      <option value="user">Utilisateur</option>
                    </select>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-2 flex-wrap">
                      {ENTITES.map(e => {
                        const on = cur.entites.includes(e);
                        return (
                          <label
                            key={e}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border cursor-pointer select-none transition-colors ${
                              on ? 'bg-white border-gray-200 text-gray-800' : 'bg-gray-50 border-gray-100 text-gray-400'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => toggle(u.email, e)}
                              className="w-3.5 h-3.5 rounded accent-blue-600 cursor-pointer"
                            />
                            <span className={`text-xs font-semibold ${e === 'METAL' ? 'text-sky-700' : e === 'PLASTIQUE' ? 'text-emerald-700' : 'text-amber-700'} ${on ? '' : 'text-gray-400'}`}>
                              {ENTITE_META[e].label}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    {none && (
                      <p className="text-[11px] text-red-500 text-center mt-1.5">
                        Aucune entité : cet utilisateur verra un lanceur vide.
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => patch(u.email, { entites: allChecked(u.email) ? [] : [...ENTITES] })}
                      className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:underline whitespace-nowrap"
                    >
                      {allChecked(u.email) ? 'Tout décocher' : 'Tout cocher'}
                    </button>
                  </td>

                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => void save(u)}
                      disabled={!dirty(u) || busy !== null}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      {busy === u.email ? '…' : 'Enregistrer'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 space-y-1">
        <p className="font-bold">⚠️ Portée réelle de cette restriction</p>
        <p>
          Le contrôle est appliqué à l&apos;affichage (lanceur, navigation, onglets). Les
          documents Firestore restent lisibles par qu&apos;autre possède la clé du projet :
          pour un vrai cloisonnement, il faut activer Firebase Authentication et restreindre
          les règles <code>firestore.rules</code> (actuellement <code>allow read, write: if true</code>).
        </p>
        <p>
          L&apos;onglet <b>Accès</b> et l&apos;import de la BOM (qui écrase la nomenclature) sont
          réservés au rôle <b>Administrateur</b>.
        </p>
      </div>
    </div>
  );
}
