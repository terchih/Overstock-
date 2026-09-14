import { useRef, useState } from 'react';
import type { SharedKey, SharedRows } from '../types';
import { IMPORT_LABELS, IMPORT_HEADERS, parseBOMCsv, parsePDPCsv, parseStockCsv, parseCorrespondanceCsv } from '../utils/csv';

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
    else if (type === 'stock' || type === 'stockTeinture') onImport(parseStockCsv(text));
    else if (type === 'correspondancePrepare') onImport(parseCorrespondanceCsv(text));
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 border-b border-gray-100 flex justify-between items-center">
          <div>
            <h2 className="text-lg font-bold text-gray-800">📥 Importer {IMPORT_LABELS[type]}</h2>
            <p className="text-sm text-gray-500 mt-1">Depuis Excel → Enregistrer en CSV ou coller depuis Excel</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">×</button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-blue-50 rounded-xl p-4">
            <p className="text-sm font-semibold text-blue-800 mb-2">📋 Colonnes attendues :</p>
            <div className="flex gap-2 flex-wrap">
              {headers.map((h, i) => (
                <span key={i} className="px-2 py-1 bg-blue-200 text-blue-800 rounded text-xs font-mono">{h}</span>
              ))}
            </div>
          </div>

          <div
            className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors"
            onClick={() => fileRef.current?.click()}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) handleFile(f);
            }}
          >
            <p className="text-gray-600 mt-2 font-medium">Glissez votre CSV ici</p>
            <p className="text-gray-400 text-sm">ou cliquez pour parcourir</p>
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
            <p className="text-sm font-medium text-gray-700 mb-1">Ou collez le CSV :</p>
            <textarea
              value={text}
              onChange={e => setText(e.target.value)}
              className="w-full h-28 px-3 py-2 border border-gray-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder={headers.join(';')}
            />
          </div>

          {preview.length > 0 && (
            <div>
              <p className="text-sm font-medium text-gray-700 mb-1">Aperçu :</p>
              <div className="overflow-x-auto border border-gray-200 rounded-lg">
                <table className="text-xs w-full">
                  <tbody>
                    {preview.map((row, i) => (
                      <tr key={i} className={i === 0 ? 'bg-gray-100 font-semibold' : 'border-t border-gray-100'}>
                        {row.slice(0, 8).map((c, j) => (
                          <td key={j} className="px-2 py-1 truncate max-w-[100px]">{c}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-3 border border-gray-200 text-gray-600 rounded-xl font-medium hover:bg-gray-50"
            >
              Annuler
            </button>
            <button
              onClick={doImport}
              disabled={!text}
              className="flex-1 py-3 bg-blue-600 text-white rounded-xl font-semibold hover:bg-blue-700 disabled:opacity-40"
            >
              ✅ Importer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
