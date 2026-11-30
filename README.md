# ALCON

Gerador de documentos e receituários a partir dos dados clínicos dos pacientes.
Stack: **Next.js 16** (Vercel) + **Supabase** (banco + login) + **GitHub**.

## O que já funciona

- Login por e-mail e senha (só a equipe cadastrada entra; nada é público).
- Topo com o título **ALCON** e a barra de comandos (hoje: *Admitir pacientes*; novos botões entram em `src/components/Painel.tsx`, no bloco "Barra de comandos").
- Upload de `.txt` com 3 colunas — **Leito, Prontuário, Nome** — com pré-visualização antes de admitir.
- Quadro de pacientes ordenado por leito, com busca e filtros (alta pendente / documentos emitidos).
- **Gerador de alta** no popup de cada paciente: tipo de internação, condições, Hb, alergia à dipirona, planejamento familiar e puerpério geram automaticamente os documentos (receituário, Noripurum, licença-maternidade, atestado 14 dias, histopatológico, TOTG, penicilina, MRPA, mapa de glicemia, canhoto HUMI, encaminhamentos).
- Medicamentos editáveis, folha à parte e receituário livre. Na pré-visualização, qualquer texto da folha pode ser editado antes de imprimir.
- Impressão em folha carta paisagem com duas vias por folha (como o modelo oficial); "Salvar como PDF" no diálogo de impressão. Data sempre a do dia.
- `/demo`: versão de demonstração com pacientes fictícias, sem banco, para testar os documentos.

Textos clínicos e regras ficam em `src/lib/alta/regras.ts`; cabeçalho/logos/cidade em `src/lib/alta/instituicao.ts`.

### Formato do .txt

Uma linha por paciente. Separador pode ser TAB, `;`, `|`, `,` ou espaços (aí o 1º termo é o leito, o 2º o prontuário e o resto o nome). Cabeçalho é opcional. Aceita arquivos em UTF-8 ou ANSI/Windows-1252. Exemplo em `exemplos/pacientes-exemplo.txt`:

```
Leito	Prontuário	Nome
101	458721	Maria das Graças Souza
102	458733	Ana Paula Ferreira Lima
```

O **prontuário** identifica o paciente: reenviar o arquivo atualiza leito e nome em vez de duplicar.

## Como colocar no ar (≈15 min)

### 1. Supabase
1. Crie um projeto em https://supabase.com (região **South America (São Paulo)**).
2. **SQL Editor** → rode `supabase/migrations/0001_pacientes.sql` e depois `0002_alta.sql`.
3. **Authentication → Users → Add user**: crie o usuário de cada pessoa da equipe (e-mail + senha, marque "Auto confirm").
4. **Authentication → Sign In / Providers → Email**: desative **"Allow new users to sign up"** para ninguém se cadastrar sozinho.
5. **Project Settings → API Keys**: copie a *Project URL* e a *Publishable key*.

### 2. Publicação (GitHub Pages)
O site é estático e publicado pelo GitHub Actions (`.github/workflows/pages.yml`) a cada push na `main`:

**https://leandromoreno-py.github.io/ALCON/**

Configuração única: no repositório, **Settings → Pages → Build and deployment → Source: GitHub Actions**.
A URL e a chave *publishable* do Supabase ficam no workflow (são públicas por natureza; quem protege os dados é o RLS).

> Também funciona na Vercel: importe o repositório e defina as mesmas variáveis (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`), sem `NEXT_PUBLIC_BASE_PATH`.

## Rodar no computador

```bash
cp .env.example .env.local   # preencha com as chaves do Supabase
npm install
npm run dev                  # http://localhost:3000
```

## Estrutura

```
src/
  app/page.tsx              página principal (carrega pacientes do Supabase)
  app/login/page.tsx        tela de login
  components/Painel.tsx     topo ALCON, comandos, lista, upload
  components/CartaoPaciente.tsx   retângulo de cada paciente
  components/ModalPaciente.tsx    popup do paciente (documentos entram aqui)
  components/ModalImportacao.tsx  pré-visualização do .txt
  lib/parsePacientes.ts     leitura do .txt
supabase/migrations/        SQL do banco
```

## Cuidados (dados de saúde / LGPD)

- A tabela tem RLS ligado: sem login, o banco não devolve nada.
- Mantenha o repositório **privado** e nunca suba arquivos `.txt` reais de pacientes nem o `.env.local`.
- Pacientes não são apagados, recebem alta (`ativo = false`), o que preserva o histórico.
