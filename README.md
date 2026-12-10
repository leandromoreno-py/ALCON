# ALCON

Gerador de documentos e receituários a partir dos dados clínicos dos pacientes.
Stack: **Next.js 16** (Vercel) + **Supabase** (banco + login) + **GitHub**.

## O que já funciona

- **Uso livre, sem login e multiusuário**: todos que abrem o site veem e editam a mesma lista, atualizada ao vivo (Supabase Realtime). Atenção: quem tiver o link vê nomes e prontuários.
- Topo com o título **ALCON** e a barra de comandos (hoje: *Admitir pacientes*; novos botões entram em `src/components/Painel.tsx`, no bloco "Barra de comandos").
- Upload de `.txt` com 3 colunas — **Leito, Prontuário, Nome** — com pré-visualização antes de admitir.
- **Controle de papéis** por paciente: INTERNADO (evolução, prescrição) ou ALTA (evolução, papéis de alta, sumário do cardex), cada papel Pendente / Impresso / Finalizado / Outro, compartilhado ao vivo e reiniciado à meia-noite (Fortaleza).
- **Divisão dos leitos** entre os usuários (botão ▦ Divisão): cada usuário com uma cor; o leito aparece na cor do responsável e a legenda do cabeçalho filtra por pessoa. A divisão fica no leito e só é apagada em "Limpar divisão".
- Quadro de pacientes ordenado por leito, com busca e filtros (alta pendente / documentos emitidos).
- **Gerador de alta** no popup de cada paciente: tipo de internação, condições, Hb, alergia à dipirona, planejamento familiar e puerpério geram automaticamente os documentos (receituário, Noripurum, licença-maternidade, atestado 14 dias, histopatológico, TOTG, penicilina, MRPA, mapa de glicemia, canhoto HUMI, encaminhamentos).
- Medicamentos editáveis, folha à parte e receituário livre. Na pré-visualização, qualquer texto da folha pode ser editado antes de imprimir.
- Impressão/PDF com **um documento por folha A4 (retrato)**; para 2 por folha, use "Páginas por folha: 2" na janela de impressão. Caixa no topo de cada página para incluir/ocultar no PDF (fica salvo). Data sempre a do dia.
- **E-Quali 2.0 turbo** (barra lateral → Documentos): formulários oficiais do HU-UFMA preenchidos sobre o próprio modelo — TCLE laqueadura (FOR.GAS.1430), pedido de marcação de cirurgia (038), aviso de cirurgia ginecológica (516, paisagem), laudo AIH (211) e requisição de exames de imagem (059, paisagem). Escolha os documentos → a paciente do quadro → preencha (dados comuns uma vez só; um campo por documento) → imprima. Um único PDF mistura páginas em retrato e paisagem. Busca de CID-10 a partir de `public/equali/cid10.json`. Os dados extras ficam na paciente (`dados_extras`) e são apagados quando ela sai do quadro; nome/documento do médico da AIH ficam lembrados no aparelho. Formulários e coordenadas em `src/lib/equali/formularios.ts`; fundos em `public/equali/fundos/`.
- **▶ Tutorial** (canto inferior da barra lateral): vídeo com capítulos clicáveis. Arquivos em `public/tutorial/` (`alcon-tutorial.mp4`, `capitulos.json`, `capa.jpg`); para regravar, o roteiro fica fora do repositório (Playwright + ffmpeg sobre o `/demo`).
- `/demo`: versão de demonstração com pacientes fictícias, sem banco, para testar os documentos.

Textos clínicos e regras ficam em `src/lib/alta/regras.ts`; cabeçalho/logos/cidade em `src/lib/alta/instituicao.ts`.

### Formato do .txt

Uma linha por paciente: **Leito, Nome, Prontuário, Data de internação (dd/mm/aaaa)** — pode colar direto do sistema. A data é opcional. Separador pode ser TAB, `;`, `|`, `,` ou espaços (aí o 1º termo é o leito, o 2º o prontuário e o resto o nome). Cabeçalho é opcional. Aceita arquivos em UTF-8 ou ANSI/Windows-1252. Exemplo em `exemplos/pacientes-exemplo.txt`:

```
Leito	Prontuário	Nome
101	458721	Maria das Graças Souza
102	458733	Ana Paula Ferreira Lima
```

O **prontuário** identifica o paciente: reenviar o arquivo atualiza leito e nome em vez de duplicar.

## Como colocar no ar (≈15 min)

### 1. Supabase
No **SQL Editor**, rode em ordem `0001_pacientes.sql`, `0002_alta.sql`, `0003_acesso_livre.sql` `0004_controle_papeis.sql` e `0005_divisao.sql` (já aplicados no projeto ALCON).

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
  components/Painel.tsx     topo ALCON, comandos, lista, upload
  components/CartaoPaciente.tsx   retângulo de cada paciente
  components/ModalPaciente.tsx    popup do paciente (documentos entram aqui)
  components/ModalImportacao.tsx  pré-visualização do .txt
  lib/parsePacientes.ts     leitura do .txt
supabase/migrations/        SQL do banco
```

## Cuidados (dados de saúde / LGPD)

- O app é de **uso livre**: quem tiver o link do site pode ver e editar a lista (nomes, leitos e prontuários). Compartilhe o link só com a equipe.
- Não é possível apagar registros pelo site (sem permissão de DELETE).
- Nunca suba arquivos `.txt` reais de pacientes para o repositório.
- Pacientes não são apagados, recebem alta (`ativo = false`), o que preserva o histórico.
