// Mostrado enquanto o .env.local não existe.
export function AvisoConfig() {
  return (
    <div className="space-y-3">
      <h2 className="text-xl font-semibold">Configure o Supabase</h2>
      <p>
        Copie o arquivo <code>.env.example</code> para <code>.env.local</code> e
        preencha a URL e a chave do seu projeto Supabase. Depois reinicie o{" "}
        <code>npm run dev</code>. O passo a passo está no README.
      </p>
    </div>
  );
}
