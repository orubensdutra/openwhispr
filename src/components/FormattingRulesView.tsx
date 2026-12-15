// Versão personalizada: tela "Formatação" (regras de maiúsculas, negrito, itálico, sublinhado).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Toggle } from "./ui/toggle";
import { PAGE_CONTENT_WIDTH_CLASS } from "./ui/pageWidth";
import { CARD_SURFACE_CLASS } from "./ui/surfaces";
import { cn } from "./lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import type {
  FormattingAlign,
  FormattingRule,
  FormattingRulesState,
  FormattingStyle,
} from "../types/electron";
import { Checkbox } from "./ui/checkbox";

type FormatKey = "upper" | "bold" | "italic" | "underline";

const FORMAT_BUTTONS: Array<{ key: FormatKey; label: string; title: string; className: string }> = [
  { key: "upper", label: "AA", title: "Maiúsculas", className: "tracking-tight" },
  { key: "bold", label: "N", title: "Negrito", className: "font-bold" },
  { key: "italic", label: "I", title: "Itálico", className: "italic font-serif" },
  { key: "underline", label: "S", title: "Sublinhado", className: "underline" },
];

const ALIGN_BUTTONS: Array<{ value: FormattingAlign; label: string }> = [
  { value: "", label: "No texto" },
  { value: "left", label: "Esquerda" },
  { value: "center", label: "Centro" },
  { value: "right", label: "Direita" },
];

const EMPTY_STYLE: FormattingStyle = {
  upper: false,
  bold: false,
  italic: false,
  underline: false,
  align: "",
};

const FORMAT_NAMES: Record<FormatKey, string> = {
  upper: "maiúsculo",
  bold: "negrito",
  italic: "itálico",
  underline: "sublinhado",
};
const ALIGN_NAMES: Record<string, string> = {
  left: "esquerda",
  center: "centralizado",
  right: "direita",
};

function describeStyle(style: FormattingStyle) {
  const words: string[] = FORMAT_BUTTONS.filter((f) => style[f.key]).map(
    (f) => FORMAT_NAMES[f.key]
  );
  if (style.align) words.push(ALIGN_NAMES[style.align]);
  return words.join(", ");
}

function hasStyle(style: FormattingStyle) {
  return FORMAT_BUTTONS.some((f) => style[f.key]) || Boolean(style.align);
}

function AlignButtons({
  value,
  onChange,
  noneLabel = "No texto",
}: {
  value: FormattingAlign;
  onChange: (value: FormattingAlign) => void;
  noneLabel?: string;
}) {
  return (
    <div className="flex items-center gap-1">
      {ALIGN_BUTTONS.map((a) => (
        <button
          key={a.value || "none"}
          type="button"
          aria-pressed={value === a.value}
          onClick={() => onChange(a.value)}
          className={cn(
            "h-9 rounded-md border px-2 text-xs transition-colors",
            value === a.value
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-transparent text-muted-foreground hover:bg-muted"
          )}
        >
          {a.value ? a.label : noneLabel}
        </button>
      ))}
    </div>
  );
}

const IMPORT_EXAMPLE = `macroscopia | maiúsculo, negrito, centralizado
helicobacter pylori | itálico
conclusão | maiúsculo, negrito, centralizado | depois: maiúsculo, negrito, esquerda
nota | negrito, esquerda, mesma linha | depois: itálico | só depois de: conclusão`;

function FormatButtons({
  value,
  onToggle,
  size = "md",
}: {
  value: FormattingStyle;
  onToggle: (key: FormatKey) => void;
  size?: "sm" | "md";
}) {
  return (
    <div className="flex items-center gap-1">
      {FORMAT_BUTTONS.map((f) => (
        <button
          key={f.key}
          type="button"
          title={f.title}
          aria-label={f.title}
          aria-pressed={value[f.key]}
          onClick={() => onToggle(f.key)}
          className={cn(
            "rounded-md border text-sm transition-colors",
            size === "sm" ? "h-7 w-8" : "h-9 w-10",
            f.className,
            value[f.key]
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-transparent text-muted-foreground hover:bg-muted"
          )}
        >
          {f.label}
        </button>
      ))}
    </div>
  );
}

function BreaksSelect({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-8 rounded-md border border-border bg-transparent px-2 text-sm"
    >
      <option value="">Padrão</option>
      {[0, 1, 2, 3, 4, 5].map((n) => (
        <option key={n} value={String(n)}>
          {n}
        </option>
      ))}
    </select>
  );
}

function rulePreview(rule: FormattingRule) {
  const text = rule.upper ? rule.phrase.toLocaleUpperCase("pt-BR") : rule.phrase;
  return (
    <span
      className={cn(
        rule.bold && "font-bold",
        rule.italic && "italic",
        rule.underline && "underline"
      )}
    >
      {text}
    </span>
  );
}

export default function FormattingRulesView() {
  const api = window.electronAPI;
  const supported = typeof api?.getFormattingRules === "function";
  const [state, setState] = useState<FormattingRulesState>({
    enabled: true,
    measures: true,
    tables: true,
    identifiers: true,
    rules: [],
  });
  const [loaded, setLoaded] = useState(false);
  const [phrase, setPhrase] = useState("");
  const [formats, setFormats] = useState<FormattingStyle>({ ...EMPTY_STYLE, bold: true });
  const [useBody, setUseBody] = useState(false);
  const [bodyStyle, setBodyStyle] = useState<FormattingStyle>({ ...EMPTY_STYLE });
  const [onlyAfter, setOnlyAfter] = useState("");
  const [sameLine, setSameLine] = useState(false);
  const [titleWord, setTitleWord] = useState(false);
  const [breaksBefore, setBreaksBefore] = useState("");
  const [breaksAfter, setBreaksAfter] = useState("");
  const [filter, setFilter] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importResult, setImportResult] = useState<Awaited<
    ReturnType<NonNullable<typeof api.parseFormattingRules>>
  > | null>(null);
  const [testText, setTestText] = useState("");
  const [testHtml, setTestHtml] = useState<string | null>(null);
  const [testPlain, setTestPlain] = useState<string | null>(null);
  const [stopPhraseDraft, setStopPhraseDraft] = useState("fim do ditado");
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!supported) return;
    api.getFormattingRules!().then((value) => {
      setState(value);
      setStopPhraseDraft(value.voiceStopPhrase || "fim do ditado");
      setLoaded(true);
    });
  }, [api, supported]);

  const persist = useCallback(
    async (next: FormattingRulesState) => {
      setState(next);
      if (!supported) return;
      const saved = await api.saveFormattingRules!(next);
      setState(saved);
    },
    [api, supported]
  );

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 3500);
  };

  const addRule = async () => {
    const trimmed = phrase.trim();
    if (!trimmed) return;
    const body = useBody && hasStyle(bodyStyle) ? bodyStyle : null;
    if (!hasStyle(formats) && !body && breaksBefore === "" && breaksAfter === "") {
      flash("Escolha pelo menos um formato.");
      return;
    }
    const rule: FormattingRule = {
      phrase: trimmed,
      ...formats,
      body,
      onlyAfter: onlyAfter.trim(),
      sameLine: sameLine && Boolean(formats.align),
      titleWord,
      breaksBefore: breaksBefore === "" ? null : Number(breaksBefore),
      breaksAfter: breaksAfter === "" ? null : Number(breaksAfter),
    };
    const key = trimmed.toLocaleLowerCase("pt-BR");
    const index = state.rules.findIndex((r) => r.phrase.toLocaleLowerCase("pt-BR") === key);
    const rules = [...state.rules];
    if (index >= 0) rules[index] = rule;
    else rules.push(rule);
    await persist({ ...state, rules });
    if (index >= 0) flash("Regra atualizada.");
    resetForm();
  };

  const resetForm = () => {
    setPhrase("");
    setFormats({ ...EMPTY_STYLE, bold: true });
    setUseBody(false);
    setBodyStyle({ ...EMPTY_STYLE });
    setOnlyAfter("");
    setSameLine(false);
    setBreaksBefore("");
    setBreaksAfter("");
    setTitleWord(false);
  };

  const editRule = (rule: FormattingRule) => {
    setPhrase(rule.phrase);
    setFormats({
      upper: rule.upper,
      bold: rule.bold,
      italic: rule.italic,
      underline: rule.underline,
      align: rule.align,
    });
    setUseBody(Boolean(rule.body));
    setBodyStyle(rule.body ? { ...rule.body } : { ...EMPTY_STYLE });
    setOnlyAfter(rule.onlyAfter);
    setSameLine(rule.sameLine);
    setTitleWord(rule.titleWord === true);
    setBreaksBefore(rule.breaksBefore == null ? "" : String(rule.breaksBefore));
    setBreaksAfter(rule.breaksAfter == null ? "" : String(rule.breaksAfter));
  };

  const removeRule = async (index: number) => {
    await persist({ ...state, rules: state.rules.filter((_, i) => i !== index) });
  };

  useEffect(() => {
    if (!importOpen || !supported) return;
    const handle = window.setTimeout(async () => {
      setImportResult(importText.trim() ? await api.parseFormattingRules!(importText) : null);
    }, 200);
    return () => window.clearTimeout(handle);
  }, [importText, importOpen, api, supported]);

  const commitImport = async (mode: "add" | "replace") => {
    if (!importResult?.rules.length) return;
    const base = mode === "replace" ? [] : state.rules;
    const incoming = new Set(importResult.rules.map((r) => r.phrase.toLocaleLowerCase("pt-BR")));
    const kept = base.filter((r) => !incoming.has(r.phrase.toLocaleLowerCase("pt-BR")));
    await persist({ ...state, rules: [...kept, ...importResult.rules] });
    flash(`${importResult.rules.length} regra(s) importada(s).`);
    setImportOpen(false);
    setImportText("");
    setImportResult(null);
  };

  const exportRules = async () => {
    if (!supported) return;
    const text = await api.formattingRulesToText!(state.rules);
    await navigator.clipboard.writeText(text);
    flash("Lista copiada. Cole num bloco de notas para guardar.");
  };

  useEffect(() => {
    if (!supported) return;
    const handle = window.setTimeout(async () => {
      if (!testText.trim()) {
        setTestHtml(null);
        setTestPlain(null);
        return;
      }
      const result = await api.previewFormattingRules!(testText);
      setTestHtml(result.html);
      // Sem regra que case, mas com medida convertida: mostra o texto puro.
      setTestPlain(result.text !== testText ? result.text : null);
    }, 200);
    return () => window.clearTimeout(handle);
  }, [testText, state, api, supported]);

  const visibleRules = useMemo(() => {
    const q = filter.trim().toLocaleLowerCase("pt-BR");
    return state.rules
      .map((rule, index) => ({ rule, index }))
      .filter(({ rule }) => !q || rule.phrase.toLocaleLowerCase("pt-BR").includes(q));
  }, [state.rules, filter]);

  if (!supported) {
    return (
      <div className={cn(PAGE_CONTENT_WIDTH_CLASS, "px-6 py-6 text-sm text-muted-foreground")}>
        Regras de formatação indisponíveis nesta versão.
      </div>
    );
  }

  return (
    <div className={cn(PAGE_CONTENT_WIDTH_CLASS, "flex flex-col gap-4 px-6 py-6")}>
      <div className={cn(CARD_SURFACE_CLASS, "flex items-start justify-between gap-4 p-4")}>
        <div>
          <div className="text-sm font-medium">Formatar trechos ao colar</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Quando um trecho da lista aparecer no ditado, ele é colado com a formatação escolhida.
            Maiúsculas e minúsculas do ditado não importam. As regras valem dentro de cada ditado:
            "o texto depois" vai até o fim daquele ditado ou até o próximo título. Funciona em
            programas que aceitam texto formatado, como o Cosmos, o Word e o Gmail.
          </p>
        </div>
        <Toggle
          checked={state.enabled}
          onChange={(enabled) => persist({ ...state, enabled })}
          ariaLabel="Ativar regras de formatação"
        />
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex items-start justify-between gap-4 p-4")}>
        <div>
          <div className="text-sm font-medium">Converter medidas e fragmentos</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Medidas ditadas viram números com uma casa decimal: "um por zero vírgula um centímetro"
            sai como 1,0 x 0,1 cm. Vale para centímetro, milímetro, micrômetro, grama, miligrama e
            quilo, em qualquer parte do texto, e só quando a medida termina com a unidade. A
            quantidade de fragmentos vai por extenso: "3 fragmentos" sai como "três fragmentos".
          </p>
        </div>
        <Toggle
          checked={state.measures !== false}
          onChange={(measures) => persist({ ...state, measures })}
          ariaLabel="Converter medidas e fragmentos"
        />
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex items-start justify-between gap-4 p-4")}>
        <div>
          <div className="text-sm font-medium">Correções por voz</div>
          <p className="mt-1 text-sm text-muted-foreground">
            No começo de uma frase, diga um destes comandos. Ele corrige o que você disse antes, no
            mesmo ditado, e não vai para o laudo:
          </p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">
            <li>"Apagar a última frase" (ou "apagar a frase anterior")</li>
            <li>"Apagar a última palavra"</li>
            <li>"Corrigir fígado para baço" (ou "trocar leve por moderada")</li>
            <li>"Nova linha" (ou "pular linha") e "novo parágrafo", em qualquer ponto da frase</li>
          </ul>
        </div>
        <Toggle
          checked={state.voiceCommands !== false}
          onChange={(voiceCommands) => persist({ ...state, voiceCommands })}
          ariaLabel="Correções por voz"
        />
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex flex-col gap-3 p-4")}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm font-medium">Encerrar o ditado por voz</div>
            <p className="mt-1 text-sm text-muted-foreground">
              Diga a frase abaixo no fim do ditado e ele termina sozinho, como se você apertasse o
              atalho. A frase não vai para o laudo. Funciona com o modelo local; pode levar um ou
              dois segundos para reagir.
            </p>
          </div>
          <Toggle
            checked={state.voiceStop === true}
            onChange={(voiceStop) => persist({ ...state, voiceStop })}
            ariaLabel="Encerrar o ditado por voz"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="voice-stop-phrase" className="text-xs text-muted-foreground">
            Frase de parada:
          </label>
          <Input
            id="voice-stop-phrase"
            value={stopPhraseDraft}
            onChange={(e) => setStopPhraseDraft(e.target.value)}
            onBlur={() => {
              const phrase = stopPhraseDraft.trim() || "fim do ditado";
              setStopPhraseDraft(phrase);
              if (phrase !== state.voiceStopPhrase) persist({ ...state, voiceStopPhrase: phrase });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            disabled={state.voiceStop !== true}
            className="h-8 max-w-[240px]"
          />
        </div>
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex items-start justify-between gap-4 p-4")}>
        <div>
          <div className="text-sm font-medium">Números de frasco e identificadores corridos</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Números ditados em grupos ficam juntos: "244-94-13" ou "244.14.13" saem como 2449413, e
            "RL-14-13" como RL1413. Depois do número do frasco vêm sempre dois-pontos: "Frasco
            2449413, pele" sai como "Frasco 2449413: pele". Decimais com vírgula, medidas, datas com
            barra e marcadores como Ki-67 ou HER-2 ficam como estão.
          </p>
        </div>
        <Toggle
          checked={state.identifiers !== false}
          onChange={(identifiers) => persist({ ...state, identifiers })}
          ariaLabel="Números de frasco e identificadores corridos"
        />
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex items-start justify-between gap-4 p-4")}>
        <div>
          <div className="text-sm font-medium">Montar tabelas ditadas</div>
          <p className="mt-1 text-sm text-muted-foreground">
            Comece com "Tabela", termine com "Fim da tabela". A primeira linha pode ser o título das
            colunas ("Cabeçalho: marcador, resultado, percentual"). Cada linha termina em ponto
            final ou "nova linha"; as células são separadas por vírgula ou "próxima coluna". "Vazio"
            deixa uma célula em branco.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            Exemplo: "Tabela. Cabeçalho: marcador, resultado. Receptor de estrógeno, positivo,
            noventa por cento. Ki-67, quinze por cento. Fim da tabela."
          </p>
        </div>
        <Toggle
          checked={state.tables !== false}
          onChange={(tables) => persist({ ...state, tables })}
          ariaLabel="Montar tabelas ditadas"
        />
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex flex-col gap-3 p-4")}>
        <div className="text-sm font-medium">Nova regra</div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") addRule();
            }}
            placeholder="Trecho, ex.: MACROSCOPIA:"
            className="min-w-[220px] flex-1"
          />
          <FormatButtons
            value={formats}
            onToggle={(key) => setFormats((f) => ({ ...f, [key]: !f[key] }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-muted-foreground">Posição do trecho:</span>
          <AlignButtons
            value={formats.align}
            onChange={(align) => setFormats((f) => ({ ...f, align }))}
          />
          {formats.align && (
            <Checkbox checked={sameLine} onChange={setSameLine}>
              Texto seguinte na mesma linha
            </Checkbox>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Com uma posição escolhida, o trecho vira um título em linha própria.
        </p>
        <Checkbox checked={titleWord} onChange={setTitleWord}>
          Só quando eu disser "título" antes (ex.: "título material")
        </Checkbox>
        <Checkbox checked={useBody} onChange={setUseBody}>
          Formatar também o texto que vem depois (até o próximo título)
        </Checkbox>
        {useBody && (
          <div className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3">
            <FormatButtons
              value={bodyStyle}
              onToggle={(key) => setBodyStyle((f) => ({ ...f, [key]: !f[key] }))}
            />
            <AlignButtons
              value={bodyStyle.align}
              onChange={(align) => setBodyStyle((f) => ({ ...f, align }))}
              noneLabel="Padrão"
            />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Quebras de linha antes:</span>
          <BreaksSelect
            value={breaksBefore}
            onChange={setBreaksBefore}
            label="Quebras de linha antes"
          />
          <span className="ml-2 text-xs text-muted-foreground">depois:</span>
          <BreaksSelect
            value={breaksAfter}
            onChange={setBreaksAfter}
            label="Quebras de linha depois"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          1 quebra = o texto continua na linha de baixo; 2 = deixa uma linha em branco. "Padrão"
          mantém o comportamento de sempre.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Só vale depois do trecho:</span>
          <Input
            value={onlyAfter}
            onChange={(e) => setOnlyAfter(e.target.value)}
            placeholder="opcional, ex.: conclusão"
            className="h-8 max-w-[240px]"
          />
        </div>
        <div className="flex gap-2">
          <Button type="button" onClick={addRule} disabled={!phrase.trim()}>
            Salvar regra
          </Button>
          <Button type="button" variant="ghost" onClick={resetForm}>
            Limpar
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            Importar lista
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportRules}
            disabled={!state.rules.length}
          >
            Copiar lista (backup)
          </Button>
        </div>
        {notice && <div className="text-sm text-primary">{notice}</div>}
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex flex-col gap-2 p-4")}>
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-medium">
            Regras <span className="text-muted-foreground">({state.rules.length})</span>
          </div>
          {state.rules.length > 8 && (
            <Input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Buscar"
              className="h-8 max-w-[200px]"
            />
          )}
        </div>
        {loaded && state.rules.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhuma regra ainda. Adicione acima ou use "Importar lista".
          </p>
        )}
        <ul className="flex flex-col divide-y divide-border">
          {visibleRules.map(({ rule, index }) => (
            <li key={rule.phrase} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0 flex-1 text-sm">
                <div className="truncate">{rulePreview(rule)}</div>
                <div className="text-xs text-muted-foreground">
                  {[
                    describeStyle(rule) + (rule.sameLine ? ", mesma linha" : ""),
                    rule.body ? `depois: ${describeStyle(rule.body)}` : "",
                    rule.onlyAfter ? `só depois de: ${rule.onlyAfter}` : "",
                    rule.titleWord ? "com título" : "",
                    rule.breaksBefore != null ? `quebras antes: ${rule.breaksBefore}` : "",
                    rule.breaksAfter != null ? `quebras depois: ${rule.breaksAfter}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => editRule(rule)}>
                Editar
              </Button>
              <button
                type="button"
                title="Apagar regra"
                aria-label={`Apagar regra ${rule.phrase}`}
                onClick={() => removeRule(index)}
                className="h-7 w-7 rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className={cn(CARD_SURFACE_CLASS, "flex flex-col gap-2 p-4")}>
        <div className="text-sm font-medium">Testar</div>
        <Textarea
          value={testText}
          onChange={(e) => setTestText(e.target.value)}
          placeholder="Digite ou cole um texto para ver como ele seria colado."
          rows={3}
        />
        {testText.trim() && (
          <div className="rounded-md border border-border p-3 text-sm whitespace-pre-wrap">
            {testHtml ? (
              // O HTML vem do motor de regras, que escapa todo o texto.
              <span dangerouslySetInnerHTML={{ __html: testHtml }} />
            ) : testPlain ? (
              <span>{testPlain}</span>
            ) : (
              <span className="text-muted-foreground">Nenhum trecho da lista encontrado.</span>
            )}
          </div>
        )}
      </div>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Importar lista de regras</DialogTitle>
            <DialogDescription>
              Uma regra por linha, partes separadas por |. Primeiro o trecho, depois os formatos
              (maiúsculo, negrito, itálico, sublinhado, esquerda, centralizado, direita, mesma
              linha). Opcional: "depois: ..." para o texto seguinte, "só depois de: ..." para exigir
              outro trecho antes, "quebras antes: 2" / "quebras depois: 1" para as linhas e "com
              título" para valer só quando se diz "título" antes do trecho.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={IMPORT_EXAMPLE}
            rows={10}
            className="font-mono text-sm"
          />
          {importResult && (
            <div className="flex flex-col gap-1 text-sm">
              <div>{importResult.rules.length} regra(s) prontas para importar.</div>
              {importResult.errors.map((err) => (
                <div key={err.line} className="text-amber-600 dark:text-amber-400">
                  Linha {err.line}: {err.reason}
                  {err.imported ? " (o resto da linha foi importado)" : " — linha ignorada"}
                </div>
              ))}
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => setImportOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => commitImport("replace")}
              disabled={!importResult?.rules.length}
            >
              Substituir todas
            </Button>
            <Button
              type="button"
              onClick={() => commitImport("add")}
              disabled={!importResult?.rules.length}
            >
              Adicionar às regras
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
