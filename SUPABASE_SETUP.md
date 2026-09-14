# 🚀 Migration vers Supabase - Guide Complet

## ✅ ÉTAPE 1: Créer compte Supabase
- [ ] Aller sur https://supabase.com
- [ ] Créer un compte gratuit (Google/GitHub)
- [ ] Créer un nouveau projet PostgreSQL
- [ ] Attendre la création du projet (~2 min)

## ✅ ÉTAPE 2: Récupérer les clés
- [ ] Dashboard Supabase → Settings → API
- [ ] Copier `Project URL` (ex: `https://xxxxx.supabase.co`)
- [ ] Copier `Anon Key` (clé publique)
- [ ] Mettre à jour `.env.local` dans le projet:
```
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGci...xxxxx
```

## ✅ ÉTAPE 3: Exécuter la migration SQL
- [ ] Dashboard Supabase → SQL Editor → New query
- [ ] Copier le contenu de `supabase-migration.sql`
- [ ] Exécuter
- [ ] Vérifier: Tables créées dans Dashboard → Explore

## ✅ ÉTAPE 4: Créer les fonctions SQL
- [ ] SQL Editor → New query
- [ ] Copier le contenu de `supabase-functions.sql`
- [ ] Exécuter
- [ ] Vérifier: Dans Database → Functions

## ✅ ÉTAPE 5: Activer Real-time (Optional mais recommandé)
- [ ] Dashboard → Database → Publications
- [ ] Sélectionner `supabase_realtime`
- [ ] Activer les tables: `pdp`, `bom`, `stock`, `stock_teinture`, `correspondance`

## ✅ ÉTAPE 6: Tester la migration
- [ ] Terminal: `npm run dev`
- [ ] Login avec admin@mrp.com / admin123
- [ ] Tester un import CSV dans BOMTab
- [ ] Vérifier dans Supabase Dashboard → Explore que les données apparaissent

## ✅ ÉTAPE 7: Déployer
- [ ] Build: `npm run build`
- [ ] Firebase deploy: `firebase deploy`

## 📊 Performance améliorée

### Avant (Firebase)
- Calcul PDP×BOM: CPU client → temps variable
- Toutes les données en mémoire

### Après (Supabase + SQL)
- ✅ Calculs côté serveur via vues matérialisées
- ✅ Indexes PostgreSQL sur PDP/BOM
- ✅ Real-time avec PostgREST
- ✅ Requêtes SQL optimisées
- ✅ Fallback localStorage automatique

## 🐛 Troubleshooting

**"Erreur de connexion à Supabase"**
→ Vérifier `.env.local` et les clés Supabase

**"Table doesn't exist"**
→ Vérifier que `supabase-migration.sql` a été exécutée correctement

**"Undefined value in storage"**
→ ✅ CORRIGÉ! Les parsers CSV ne créent plus d'undefined

**Data pas synchronisé**
→ Vérifier Real-time activé dans Supabase Dashboard

## 📝 Fichiers modifiés

- ✅ `src/supabase.ts` - Client Supabase
- ✅ `src/utils/store-supabase.ts` - Nouvelle couche de persistance
- ✅ `src/App.tsx` - Import desde store-supabase
- ✅ `src/components/AuthPage.tsx` - Import desde store-supabase
- ✅ `.env.local` - Clés Supabase
- ✅ `supabase-migration.sql` - Script de création des tables
- ✅ `supabase-functions.sql` - Fonctions SQL pour calculs
