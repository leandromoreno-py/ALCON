import type { FaixaHb, FolhaParte, FormAlta, ItemReceita, Planejamento, ReceituarioLivre } from "./tipos";

/* ============================================================
 * Modelos de texto e regras de geração dos documentos de alta.
 * Todo texto clínico fica neste arquivo, para ajustar sem mexer no visual.
 * ============================================================ */

let contador = 0;
export const novoUid = () => `i${Date.now().toString(36)}${(contador++).toString(36)}`;

const item = (tag: ItemReceita["tag"], nome: string, quantidade: string, posologia: string): ItemReceita => ({
  uid: novoUid(),
  tag,
  nome,
  quantidade,
  posologia,
});

export function ferroPorHb(hb: FaixaHb): ItemReceita {
  return hb === "maior11"
    ? item("ferro", "Sulfato Ferroso 40 mg", "90 comp", "Tomar 01 comprimido antes do almoço por 03 meses.")
    : item(
        "ferro",
        "Sulfato Ferroso 40 mg",
        "360 comp",
        "Tomar 02 comprimidos 30min antes do almoço e 02 comprimidos 30min antes do jantar por 03 meses."
      );
}

export function analgesico(alergiaDipirona: boolean): ItemReceita {
  return alergiaDipirona
    ? item("analgesico", "Paracetamol 750 mg", "01 caixa", "Tomar 01 comprimido de 6/6h, se dor ou febre.")
    : item("analgesico", "Dipirona 1 g", "01 caixa", "Tomar 01 comprimido de 6/6h, se dor ou febre.");
}

export const dimeticona = () =>
  item("dimeticona", "Dimeticona 40 mg", "01 caixa", "Tomar 01 comprimido 8/8h, se gases.");

export const ibuprofeno = () =>
  item("ibuprofeno", "Ibuprofeno 600 mg", "06 comp", "Tomar 01 comprimido 12/12 horas por 03 dias.");

export function receitaPadrao(hb: FaixaHb, alergiaDipirona: boolean): ItemReceita[] {
  return [analgesico(alergiaDipirona), ferroPorHb(hb), dimeticona(), ibuprofeno()];
}

/** Troca o item marcado com `tag` mantendo a posição (ou acrescenta, se não houver). */
export function trocarItem(lista: ItemReceita[], novo: ItemReceita): ItemReceita[] {
  const i = lista.findIndex((x) => x.tag === novo.tag);
  if (i === -1) return [...lista, novo];
  const copia = [...lista];
  copia[i] = novo;
  return copia;
}

export function formInicial(p: {
  nome: string;
  prontuario: string;
  dataInternacao?: string | null;
}): FormAlta {
  const di = p.dataInternacao ?? "";
  return {
    nome: p.nome,
    prontuario: p.prontuario,
    dataInternacao: di,
    tipo: null,
    condicoes: [],
    hb: "maior11",
    alergiaDipirona: false,
    receita: receitaPadrao("maior11", false),
    rafia: null,
    folhasParte: [],
    antibioticos: [],
    controleEspecial: [],
    sinaisAlarme: true,
    destaques: [],
    evolucao: "",
    planejamento: [],
    puerperio: "ubs",
    livres: [],
  };
}

export const novaFolhaParte = (via = "USO ORAL"): FolhaParte => ({
  uid: novoUid(),
  via,
  itens: [{ uid: novoUid(), nome: "", quantidade: "", posologia: "" }],
});

export const novoLivre = (): ReceituarioLivre => ({ uid: novoUid(), titulo: "", texto: "" });

/** Converte rascunhos salvos em versões anteriores do formulário. */
export function migrarForm(base: FormAlta, salvo: Record<string, unknown> | null): FormAlta {
  if (!salvo) return base;
  const f = { ...base, ...salvo } as FormAlta & {
    folhaParte?: { via: string; itens: ItemReceita[] };
    receituarioLivre?: string;
    dataParto?: string;
  };
  if (!Array.isArray(f.folhasParte)) {
    f.folhasParte = f.folhaParte?.itens?.length ? [{ uid: novoUid(), via: f.folhaParte.via, itens: f.folhaParte.itens }] : [];
  }
  if (!Array.isArray(f.livres)) {
    f.livres = f.receituarioLivre?.trim() ? [{ uid: novoUid(), titulo: "", texto: f.receituarioLivre }] : [];
  }
  delete f.folhaParte;
  delete f.receituarioLivre;
  delete f.dataParto;
  if (!Array.isArray(f.antibioticos)) f.antibioticos = [];
  if (!Array.isArray(f.controleEspecial)) f.controleEspecial = [];
  if (typeof f.sinaisAlarme !== "boolean") f.sinaisAlarme = true;
  if (!Array.isArray(f.destaques)) f.destaques = [];
  if (typeof f.evolucao !== "string") f.evolucao = "";
  if (f.rafia === undefined) f.rafia = null;
  // "DIU" antigo virou "DIU no HUMI"
  f.planejamento = (f.planejamento ?? []).map((p) => ((p as string) === "diu" ? "diu_humi" : p)).filter((p) => p in PLANEJAMENTO);
  return f;
}

/* ------------------------- Documentos ------------------------- */

export type ItemImpresso = { nome: string; quantidade: string; posologia: string };

export type Bloco =
  | { t: "p"; texto: string; negrito?: boolean; italico?: boolean; centro?: boolean; grande?: boolean; sublinhado?: boolean; justificado?: boolean }
  | { t: "via"; texto: string }
  | { t: "itens"; itens: ItemImpresso[] }
  | { t: "lista"; itens: string[] }
  | { t: "espaco" };

export type Documento =
  | {
      kind: "folha";
      id: string;
      rotulo: string;
      titulo: string | null;
      mostrarNome: boolean;
      blocos: Bloco[];
      fecho?: string;
    }
  | { kind: "canhoto"; id: string; rotulo: string }
  | { kind: "controle"; id: string; rotulo: string; via: string; itens: ItemImpresso[] }
  | { kind: "mrpa"; id: string; rotulo: string }
  | { kind: "glicemia"; id: string; rotulo: string };

const RECEITUARIO = "RECEITUÁRIO MÉDICO";

const receita = (id: string, rotulo: string, blocos: Bloco[]): Documento => ({
  kind: "folha",
  id,
  rotulo,
  titulo: RECEITUARIO,
  mostrarNome: true,
  blocos,
});

const destaque = (texto: string): Bloco => ({ t: "p", texto, negrito: true, italico: true, centro: true });

const HISTOPATOLOGICO = receita("histopatologico", "Histopatológico", [
  { t: "espaco" },
  {
    t: "p",
    texto:
      "RECEBER RESULTADO DE HISTOPATOLÓGICO NO SETOR DE PATOLOGIA DO HOSPITAL PRESIDENTE DUTRA (HOSPITAL DE ORIGEM) EM 40-60 DIAS APÓS O PROCEDIMENTO.",
    negrito: true,
    centro: true,
    grande: true,
  },
  { t: "p", texto: "(LEVAR RG)", negrito: true, centro: true, grande: true },
  { t: "p", texto: "TELEFONE PARA CONTATO: 2109-1054", negrito: true, centro: true },
]);

/** Encaminhamento à UBS de referência (puerpério). Também acompanha as opções de DIU. */
const ENCAMINHAMENTO_UBS = receita("puerperio-ubs", "Encaminhamento UBS (puerpério)", [
  { t: "espaco" },
  destaque("ENCAMINHO À UNIDADE BÁSICA DE SAÚDE (UBS) DE REFERÊNCIA PARA ACOMPANHAMENTO PUERPERAL, CONFORME AGENDAMENTO PRÉVIO."),
]);

/** Solicitação de β-HCG (acompanha as duas opções de DIU). */
const SOLICITACAO_BHCG = receita("bhcg", "Solicitação de β-HCG", [
  { t: "p", texto: "SOLICITAÇÃO", negrito: true, centro: true },
  { t: "espaco" },
  destaque("SOLICITO DOSAGEM SÉRICA DE BETA-HCG"),
  { t: "p", texto: "(Realizar dois dias antes do ambulatório para colocação de DIU)", italico: true, centro: true },
]);

/** Para todas as pacientes (pode ser desmarcado no formulário). */
const SINAIS_ALARME = receita("sinais-alarme", "Orientações de alta – sinais de alarme", [
  { t: "via", texto: "ORIENTAÇÕES DE ALTA - SINAIS DE ALARME" },
  { t: "p", texto: "Retorno imediato ao pronto-atendimento obstétrico do HUMI em caso de:" },
  {
    t: "lista",
    itens: [
      "Febre (temperatura ≥ 37,8 °C);",
      "Dor intensa, edema importante ou secreção purulenta na rafia perineal;",
      "Sangramento vaginal aumentado;",
      "Lóquios com odor fétido.",
    ],
  },
]);

/** Parto normal com rafia: orientações de higiene. */
const ORIENTACOES_RAFIA = receita("orientacoes-rafia", "Orientações de alta (rafia)", [
  { t: "p", texto: "ORIENTAÇÕES DE ALTA HOSPITALAR", negrito: true, centro: true },
  { t: "espaco" },
  { t: "p", texto: "1. CUIDADOS PUERPERAIS E COM A REGIÃO ÍNTIMA:", negrito: true },
  {
    t: "lista",
    itens: [
      "Cuidados puerperais, higiene íntima local e compressa fria em região vulvar 2x/dia.",
      "Realizar higiene íntima local com água corrente e sabonete neutro após cada evacuação e a cada troca de absorvente, secando delicadamente com toalha limpa ou gaze, sem esfregar.",
      "Trocar o absorvente externo com frequência (a cada 3 a 4 horas ou sempre que úmido). Não utilizar absorventes internos ou duchas vaginais.",
      "Os pontos na região vulvar foram feitos com fio absorvível e são absorvidos/caem sozinhos em cerca de 10 a 20 dias (não é preciso retirar no posto, apenas avaliar na consulta puerperal em 7 a 10 dias).",
    ],
  },
]);

const PLANEJAMENTO: Record<Planejamento, Documento[]> = {
  diu_humi: [
    receita("diu-humi", "Encaminhamento DIU (HUMI)", [
      { t: "espaco" },
      destaque("ENCAMINHO AO AMBULATÓRIO DE DIU DO HUMI"),
      { t: "lista", itens: ["TRAZER EXAME DE BETA-HCG NO MOMENTO DA CONSULTA."] },
    ]),
    SOLICITACAO_BHCG,
    ENCAMINHAMENTO_UBS,
  ],
  diu_ubs: [
    receita("diu-ubs", "Encaminhamento DIU (UBS)", [
      { t: "espaco" },
      destaque("ENCAMINHO AO AMBULATÓRIO DE DIU NA UNIDADE BÁSICA DE REFERÊNCIA"),
      { t: "lista", itens: ["LEVAR EXAME DE BETA-HCG NO MOMENTO DA CONSULTA."] },
    ]),
    SOLICITACAO_BHCG,
    ENCAMINHAMENTO_UBS,
  ],
  implanon: [
    receita("implanon", "Encaminhamento Implanon (UBS)", [
      { t: "espaco" },
      destaque(
        "ENCAMINHO A UNIDADE BÁSICA DE SAÚDE PARA ORIENTAÇÕES SOBRE PLANEJAMENTO FAMILIAR. PACIENTE COM INTERESSE EM COLOCAÇÃO DE IMPLANON."
      ),
    ]),
  ],
  laqueadura_realizada: [HISTOPATOLOGICO],
  laqueadura_interesse: [
    receita("laqueadura", "Encaminhamento laqueadura", [
      { t: "espaco" },
      destaque("ENCAMINHO AO AMBULATÓRIO DE PLANEJAMENTO FAMILIAR"),
      destaque("(Laqueadura tubária)"),
    ]),
  ],
  injetavel_trimestral: [
    receita("inj-trimestral", "Injetável trimestral", [
      { t: "via", texto: "INTRAMUSCULAR CONTÍNUO" },
      {
        t: "itens",
        itens: [
          {
            nome: "Acetato de Medroxiprogesterona 150 mg/ml",
            quantidade: "uso contínuo",
            posologia: "Aplicar em glúteo, a cada 90 dias, sempre na mesma data. Iniciar 30 dias após o parto.",
          },
        ],
      },
    ]),
  ],
  injetavel_mensal: [
    receita("inj-mensal", "Injetável mensal", [
      { t: "via", texto: "INTRAMUSCULAR CONTÍNUO" },
      {
        t: "itens",
        itens: [
          {
            nome: "Acetato de Medroxiprogesterona 50 mg",
            quantidade: "uso contínuo",
            posologia: "Aplicar em glúteo, a cada 30 dias, sempre na mesma data. Iniciar 30 dias após o procedimento.",
          },
        ],
      },
    ]),
  ],
  desogestrel: [
    receita("desogestrel", "Desogestrel", [
      { t: "via", texto: "USO ORAL" },
      {
        t: "itens",
        itens: [
          {
            nome: "Desogestrel 75 mcg",
            quantidade: "uso contínuo",
            posologia:
              "Tomar 1 comprimido 1 vez ao dia. Iniciar 40 dias após o parto, permanecer em uso durante o período da amamentação.",
          },
        ],
      },
    ]),
  ],
};

const limpa = (i: ItemReceita): ItemImpresso => ({ nome: i.nome, quantidade: i.quantidade, posologia: i.posologia });
const preenchido = (i: ItemReceita) => i.nome.trim() !== "";

export function gerarDocumentos(f: FormAlta): Documento[] {
  const docs: Documento[] = [];
  const nome = f.nome.toUpperCase();
  const pront = f.prontuario;
  // A alta é referente à data de internação: atestado e licença contam a partir dela.
  const inicio = f.dataInternacao || "___/___/_____";

  // 1. Receituário principal
  const itens = f.receita.filter(preenchido);
  if (itens.length) {
    docs.push(receita("receita", "Receituário de alta", [{ t: "via", texto: "USO ORAL" }, { t: "itens", itens: itens.map(limpa) }]));
  }

  // 1b. Orientações de alta – sinais de alarme (todas as pacientes, por padrão)
  if (f.sinaisAlarme) docs.push(SINAIS_ALARME);

  // 2. Noripurum (Hb < 9)
  if (f.hb === "menor9") {
    docs.push(
      receita("noripurum", "Noripurum IV", [
        { t: "via", texto: "USO INJETÁVEL" },
        {
          t: "itens",
          itens: [
            {
              nome: "Noripurum 20 mg/ml",
              quantidade: "10 ampolas",
              posologia:
                "Fazer 02 ampolas (10 ml) + 200 ml SF 0,9%, IV, em 60-90 min.\nRepetir aplicação semanalmente. (Total de aplicações: 05)",
            },
          ],
        },
      ])
    );
  }

  // 3. Folhas à parte (uma por via)
  f.folhasParte.forEach((fp, i) => {
    const itens = fp.itens.filter(preenchido);
    if (!itens.length) return;
    const via = (fp.via || "USO ORAL").toUpperCase();
    docs.push(receita(`folha-parte-${i}`, `Folha à parte · ${via}`, [{ t: "via", texto: via }, { t: "itens", itens: itens.map(limpa) }]));
  });

  // 3b. Antibióticos: cada receituário sai em 2 folhas idênticas
  f.antibioticos.forEach((fp, i) => {
    const itens = fp.itens.filter(preenchido);
    if (!itens.length) return;
    const via = (fp.via || "USO ORAL").toUpperCase();
    [1, 2].forEach((n) =>
      docs.push(
        receita(`antibiotico-${i}-${n}`, `Antibiótico · ${via} (${n}/2)`, [{ t: "via", texto: via }, { t: "itens", itens: itens.map(limpa) }])
      )
    );
  });

  // 3c. Controle especial: formulário oficial, 2 folhas idênticas por receituário
  f.controleEspecial.forEach((fp, i) => {
    const itens = fp.itens.filter(preenchido);
    if (!itens.length) return;
    const via = (fp.via || "USO ORAL").toUpperCase();
    [1, 2].forEach((n) =>
      docs.push({ kind: "controle", id: `controle-${i}-${n}`, rotulo: `Controle especial · ${via} (${n}/2)`, via, itens: itens.map(limpa) })
    );
  });

  // 4. Tipo de internação
  if (f.tipo === "parto_normal" || f.tipo === "parto_cesareo") {
    docs.push({
      kind: "folha",
      id: "licenca",
      rotulo: "Licença-maternidade (120 dias)",
      titulo: "ATESTADO DE LICENÇA MATERNIDADE",
      mostrarNome: false,
      blocos: [
        { t: "espaco" },
        {
          t: "p",
          justificado: true,
          texto: `ATESTO PARA OS DEVIDOS FINS QUE A SRA. ${nome}, REGISTRO HOSPITALAR Nº ${pront}, DEVERÁ AFASTAR-SE DO TRABALHO POR UM PERÍODO DE 120 (CENTO E VINTE) DIAS A PARTIR DE **${inicio}** DE CONFORMIDADE COM O QUE DISPÕE O PARÁGRAFO 1º DO ART. 392 DA CONSOLIDAÇÃO DAS LEIS DO TRABALHO E O ART. 3º E DECRETO Nº 75.207/75.`,
        },
      ],
    });
    // Retirada de pontos: só na cesárea (no parto normal, a rafia usa fio absorvível)
    if (f.tipo === "parto_cesareo") {
      docs.push({
        kind: "folha",
        id: "pontos",
        rotulo: "Encaminhamento retirada de pontos",
        titulo: "ENCAMINHAMENTO À UNIDADE BÁSICA DE SAÚDE",
        mostrarNome: true,
        blocos: [
          { t: "espaco" },
          {
            t: "p",
            justificado: true,
            texto:
              "ENCAMINHO PACIENTE EM PUERPÉRIO PARA ACOMPANHAMENTO NA ATENÇÃO PRIMÁRIA À SAÚDE PARA RETIRADA DE PONTOS CIRÚRGICOS ENTRE 7 A 14 DIAS APÓS O PARTO.",
          },
        ],
        fecho: "ATENCIOSAMENTE,",
      });
    }
    if (f.tipo === "parto_normal" && f.rafia === "com") docs.push(ORIENTACOES_RAFIA);
  }

  if (f.tipo === "abortamento" || f.tipo === "amiu") {
    docs.push({
      kind: "folha",
      id: "atestado14",
      rotulo: "Atestado 14 dias",
      titulo: "ATESTADO MÉDICO",
      mostrarNome: false,
      blocos: [
        { t: "espaco" },
        {
          t: "p",
          justificado: true,
          texto: `ATESTO PARA OS DEVIDOS FINS QUE A SRA. ${nome}, REGISTRO HOSPITALAR Nº ${pront}, NECESSITA DE AFASTAMENTO DE SUAS ATIVIDADES LABORAIS POR 14 (QUATORZE) DIAS A PARTIR DE **${inicio}**, EM CONFORMIDADE COM O QUE DISPÕE O ART. 395 DA CONSOLIDAÇÃO DAS LEIS DO TRABALHO.`,
        },
      ],
    });
    docs.push(HISTOPATOLOGICO);
  }

  // 5. Condições
  const c = new Set(f.condicoes);
  if (c.has("dmg")) {
    docs.push(
      receita("totg", "TOTG 75g", [
        { t: "p", texto: "SOLICITO", negrito: true, italico: true, centro: true, grande: true },
        { t: "p", texto: "1. TOTG 75g", negrito: true },
        { t: "lista", itens: ["Glicemia em jejum", "1 hora após dextrosol", "2 horas após dextrosol"] },
        { t: "espaco" },
        { t: "p", texto: "REALIZAR 6 SEMANAS APÓS O PARTO", negrito: true, sublinhado: true },
      ])
    );
  }
  if (c.has("sifilis")) {
    docs.push(
      receita("sifilis", "Penicilina benzatina", [
        { t: "via", texto: "USO INTRAMUSCULAR" },
        {
          t: "p",
          texto:
            "1. BENZILPENICILINA BENZATINA 1.200.000 UI 4 ML (300.000 UI/ML) – ADMINISTRAR UMA DOSE A CADA SEMANA, SEGUINDO A PROGRAMAÇÃO:",
        },
        { t: "espaco" },
        { t: "p", texto: "1ª DOSE: ____/____/______" },
        { t: "p", texto: "2ª DOSE: ____/____/______" },
        { t: "p", texto: "3ª DOSE: ____/____/______" },
      ])
    );
  }

  // 6. Planejamento familiar (sem repetir documentos)
  for (const p of f.planejamento) for (const d of PLANEJAMENTO[p] ?? []) docs.push(d);

  // 7. Puerpério
  if (f.puerperio === "ubs") docs.push(ENCAMINHAMENTO_UBS);
  if (f.puerperio === "pne_humi") {
    docs.push(
      receita("puerperio-pne", "Encaminhamento PNE-HUMI", [
        { t: "espaco" },
        destaque(
          "ENCAMINHO AO AMBULATÓRIO DE PUERPÉRIO ESPECIALIZADO (SETOR DO PNE-HUMI), CONFORME AGENDAMENTO PRÉVIO."
        ),
      ])
    );
  }
  if (c.has("alto_risco") || f.puerperio === "pne_humi") {
    docs.push({ kind: "canhoto", id: "canhoto", rotulo: "Canhoto de marcação HUMI" });
  }

  // 8. Receituários livres (título opcional + texto)
  f.livres.forEach((l, i) => {
    if (!l.texto.trim() && !l.titulo.trim()) return;
    const blocos: Bloco[] = [];
    if (l.titulo.trim()) blocos.push({ t: "via", texto: l.titulo.trim().toUpperCase() });
    l.texto.split(/\n/).forEach((linha) => blocos.push(linha.trim() ? { t: "p", texto: linha } : { t: "espaco" }));
    docs.push(receita(`livre-${i}`, l.titulo.trim() ? `Receituário livre · ${l.titulo.trim()}` : "Receituário livre", blocos));
  });

  // 9. Folhas próprias (MRPA / glicemia)
  if (c.has("has")) docs.push({ kind: "mrpa", id: "mrpa", rotulo: "MRPA" });
  if (c.has("dm2")) docs.push({ kind: "glicemia", id: "glicemia", rotulo: "Mapa de glicemia" });

  // Remove duplicados (ex.: histopatológico por abortamento + laqueadura)
  const vistos = new Set<string>();
  return docs.filter((d) => (vistos.has(d.id) ? false : (vistos.add(d.id), true)));
}

/** Data de hoje em dd/mm/aaaa (fuso do navegador). */
export function hoje() {
  return new Date().toLocaleDateString("pt-BR");
}

/** Aceita "12032025", "12/3/2025" etc. e devolve "12/03/2025" quando válido. */
export function normalizarData(v: string): string {
  const d = v.replace(/\D/g, "");
  if (d.length === 8) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[3]}`;
  return v;
}

export function isoParaBr(iso: string | null | undefined) {
  if (!iso) return "";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : "";
}

export function brParaIso(br: string): string | null {
  const m = br.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
