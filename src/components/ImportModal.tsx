import { useMemo, useRef, useState } from 'react';
import type { SharedKey, SharedRows, BOMType } from '../types';
import {
  IMPORT_LABELS, IMPORT_HEADERS, parsePDPCsv, parseStockCsv,
  parseCorrespondanceCsv, parseCsvMatrix, matrixToCsvText, rowsFromEmballageMatrix, rowsFromBomMatrix,
} from '../utils/csv';
import type { ImportReport } from '../utils/csv';

interface Props {
  type: SharedKey;
  onImport: (r: SharedRows) => void;
  onClose: () => void;
  bomDefaultType?: BOMType;
  headers?: string[];
}

const isXlsx = (name: string): boolean => /\.(xlsx|xlsm|xls|ods)$/i.test(name);

const readSheetAsMatrix = async (f: File): Promise<string[][]> => {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error('Aucun onglet lisible');
  return XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' })
    .map(r => (Array.isArray(r) ? r : [])
      .map(c => (c === null || c === undefined ? '' : String(c).trim())));
};

export default function ImportModal({ type, onImport, onClose, bomDefaultType, headers: headersProp }: Props) {
  const [text, setText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [defaultSociete, setDefaultSociete] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const headers = headersProp ?? IMPORT_HEADERS[type];

  // Une seule source de vérité : le texte. L'aperçu, le rapport et l'import
  // partagent exactement la même matrice dérivée.
  const matrix = useMemo(() => parseCsvMatrix(text), [text]);

  const result = useMemo<{ rows: SharedRows; report: ImportReport } | null>(() => {
    if (matrix.length < 2) return null;
    if (type === 'emballage') {
      const { rows, report } = rowsFromEmballageMatrix(matrix, { defaultSociete });
      return { rows, report };
    }
    if (type === 'bomPlastique' || type === 'bomEmballage' || type === 'bomMetal') {
      const { rows, report } = rowsFromBomMatrix(matrix, { defaultType: bomDefaultType });
      return { rows, report };
    }
    const t = matrixToCsvText(matrix);
    const rows = (
      type === 'pdp' ? parsePDPCsv(t)
      : type === 'correspondancePrepare' ? parseCorrespondanceCsv(t)
      : parseStockCsv(t)
    ) as SharedRows;
    return {
      rows,
      report: {
        rows: rows.length, skipped: 0, noConso: 0,
        unknownHeaders: [], ignoredHeaders: [], missingFields: [],
        fatal: rows.length > 0 ? null : 'Aucune ligne exploitable.',
      },
    };
  }, [matrix, type, defaultSociete, bomDefaultType]);

  const report = result?.report ?? null;
  const blocked = !result || Boolean(report?.fatal) || (report?.rows ?? 0) === 0;

  const handleFile = async (f: File) => {
    setBusy(true);
    setNotice(null);
    try {
      if (isXlsx(f.name)) {
        const m = await readSheetAsMatrix(f);
        if (m.length === 0) throw new Error('Feuille vide');
        setText(matrixToCsvText(m));
        setNotice(`Classeur lu (onglet « ${f.name} ») — formules converties en valeurs.`);
      } else {
        const t = await f.text();
        setText(t);
      }
    } catch {
      setNotice('Lecture du fichier impossible.');
      setText('');
    } finally {
      setBusy(false);
    }
  };

  const doImport = () => {
    if (blocked || !result) return;
    onImport(result.rows);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto ring-1 ring-black/5"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-start">
          <div>
            <h2 className="text-base font-bold text-slate-900">Importer {IMPORT_LABELS[type]}</h2>
            <p className="text-xs text-slate-500 mt-1">Fichier Excel (.xlsx) directement, ou CSV / coller</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors text-xl leading-none">×</button>
        </div>

        <div className="p-6 space-y-5">
          <div className="bg-slate-50 rounded-xl p-4 ring-1 ring-slate-200">
            <p className="text-xs font-bold text-slate-600 mb-2 uppercase tracking-wide">Colonnes attendues</p>
            <div className="flex gap-1.5 flex-wrap">
              {headers.map((h, i) => (
                <span key={i} className="px-2 py-1 bg-white text-slate-600 rounded-md text-[11px] font-mono ring-1 ring-slate-200">{h}</span>
              ))}
            </div>
          </div>

          <div
            className="border-2 border-dashed border-slate-200 rounded-xl p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50/50 transition-colors"
            onClick={() => fileRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) void handleFile(f);
            }}
          >
            <p className="text-slate-700 font-semibold text-sm">
              {busy ? 'Lecture en cours…' : 'Glissez votre fichier .xlsx ou .csv ici'}
            </p>
            <p className="text-slate-400 text-xs mt-1">ou cliquez pour parcourir — formules Excel converties en valeurs</p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,.xlsx,.xlsm,.xls,.ods"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void handleFile(f);
                e.target.value = '';
              }}
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wide">Ou collez le CSV</p>
            <textarea
              value={text}
              onChange={e => { setText(e.target.value); setNotice(null); }}
              className="w-full h-28 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-700 focus:bg-white focus:outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
              placeholder={headers.join(';')}
            />
          </div>

          {type === 'emballage' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wide">
                Société par défaut <span className="normal-case font-normal text-slate-400">(appliquée si la colonne Société est absente)</span>
              </label>
              <input
                value={defaultSociete}
                onChange={e => setDefaultSociete(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
                placeholder="ex. Overstock"
              />
            </div>
          )}

          {notice && (
            <p className="text-xs text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">{notice}</p>
          )}

          {matrix.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-700 mb-1.5 uppercase tracking-wide">Aperçu</p>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="text-[11px] w-full">
                  <tbody>
                    {matrix.slice(0, 6).map((row, i) => (
                      <tr key={i} className={i === 0 ? 'bg-slate-100 font-semibold text-slate-700' : 'border-t border-slate-100 text-slate-600'}>
                        {row.slice(0, 8).map((c, j) => (
                          <td key={j} className="px-2.5 py-1.5 truncate max-w-[100px] font-mono">{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {report && (
            <div className="bg-slate-50 rounded-xl p-4 ring-1 ring-slate-200 space-y-1.5">
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wide">Rapport d'import</p>
              <p className={`text-xs font-semibold ${report.fatal ? 'text-red-600' : 'text-emerald-700'}`}>
                {report.fatal ?? `${report.rows} ligne(s) prête(s) à importer`}
              </p>
              {!report.fatal && report.skipped > 0 && (
                <p className="text-xs text-slate-500">{report.skipped} ligne(s) ignorées (en-tête répété ou référence vide)</p>
              )}
              {!report.fatal && report.noConso > 0 && (
                <p className="text-xs text-amber-700">⚠ {report.noConso} ligne(s) sans consommation — vérifiez le #N/A de votre recherche externe</p>
              )}
              {report.ignoredHeaders.length > 0 && (
                <p className="text-xs text-slate-500">
                  Colonnes calculées ignorées puis recalculées : <b>{report.ignoredHeaders.join(' · ')}</b>
                </p>
              )}
              {report.unknownHeaders.length > 0 && (
                <p className="text-xs text-orange-600">
                  Colonnes non reconnues : <b>{report.unknownHeaders.join(' · ')}</b>
                </p>
              )}
              {report.missingFields.length > 0 && (
                <p className="text-xs text-orange-600">
                  Colonnes absentes du fichier : <b>{report.missingFields.join(' · ')}</b>
                </p>
              )}
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={doImport}
              disabled={blocked || busy}
              className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-all hover:shadow-lg hover:shadow-slate-900/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Importer{result ? ` (${result.report.rows})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
