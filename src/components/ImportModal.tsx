import { useRef, useState } from 'react';
import type { SharedKey, SharedRows } from '../types';
import { IMPORT_LABELS, IMPORT_HEADERS, parseBOMCsv, parsePDPCsv, parseStockCsv, parseCorrespondanceCsv, parseEmballageCsv } from '../utils/csv';

interface Props {
  type: SharedKey;
  onImport: (r: SharedRows) => void;
  onClose: () => void;
}

export default function ImportModal({ type, onImport, onClose }: Props) {
  const [text, setText] = useState('');
  const [preview, setPreview] = useState<string[][]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const headers = IMPORT_HEADERS[type];

  const handleFile = (f: File) => {
    const r = new FileReader();
    r.onload = e => {
      const t = e.target?.result as string;
      setText(t);
      const firstLine = t.trim().split(/\r?\n/)[0] || '';
      const sep = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
      setPreview(
        t.trim().split(/\r?\n/).slice(0, 6).map(l =>
          l.split(sep).map(x => x.trim().replace(/^"|"$/g, ''))
        )
      );
    };
    r.readAsText(f, 'UTF-8');
  };

  const doImport = () => {
    if (!text) return;
    if (type === 'pdp') onImport(parsePDPCsv(text));
    else if (type === 'bom') onImport(parseBOMCsv(text));
    else if (type === 'stock' || type === 'stockTeinture' || type === 'stockMetal') onImport(parseStockCsv(text));
    else if (type === 'emballage') onImport(parseEmballageCsv(text));
    else if (type === 'correspondancePrepare') onImport(parseCorrespondanceCsv(text));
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
            <p className="text-xs text-slate-500 mt-1">Depuis Excel → Enregistrer en CSV, ou coller directement</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors text-xl leading-none">×</button>
        </div>

        <div className="p-6 space-y-5">
          <div className="bg-slate-50 rounded-xl p-4 ring-1 ring-slate-100">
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
              if (f) handleFile(f);
            }}
          >
            <p className="text-slate-700 font-semibold text-sm">Glissez votre fichier CSV ici</p>
            <p className="text-slate-400 text-xs mt-1">ou cliquez pour parcourir</p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Ou collez le CSV</p>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              className="w-full h-28 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono text-slate-700 focus:bg-white focus:outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-500/10"
              placeholder={headers.join(';')}
            />
          </div>

          {preview.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-600 mb-1.5 uppercase tracking-wide">Aperçu</p>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="text-[11px] w-full">
                  <tbody>
                    {preview.map((row, i) => (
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

          <div className="flex gap-3 pt-1">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 border border-slate-200 text-slate-600 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              onClick={doImport}
              disabled={!text}
              className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-semibold transition-all hover:shadow-lg hover:shadow-slate-900/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Importer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
