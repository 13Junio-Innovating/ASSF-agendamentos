// Dados públicos do projeto no Supabase. A chave "publishable" pode ficar no
// navegador: quem protege os dados são as regras do banco.
// NUNCA coloque aqui a chave "secret" ou "service_role".
const SUPABASE_URL = 'https://ujyhhlokkizzjptouvbj.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_877f4XLZMxopOjsIgasqzQ_TjRQcJQF';

// Fica null enquanto o projeto não estiver configurado ou a biblioteca não carregar.
const db = SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  : null;

// Retorna true ou false; lança erro se não for possível consultar o banco.
async function isAdmin(userId) {
  const { data, error } = await db.from('admins').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}
