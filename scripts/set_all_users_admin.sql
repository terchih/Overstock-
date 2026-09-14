-- Met à jour tous les utilisateurs pour qu'ils aient le rôle 'admin'
UPDATE users SET role = 'admin';

-- Vérifier le résultat:
SELECT id, email, role FROM users LIMIT 100;
