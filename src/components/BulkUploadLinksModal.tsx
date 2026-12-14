import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
  AlertCircle,
  Table2,
  Copy,
  Check,
} from 'lucide-react';
import { api } from '../services/api.js';
import { Brand, GatewayAccount } from '../types/index.js';

interface BulkUploadLinksModalProps {
  brands: Brand[];
  gateways: GatewayAccount[];
  onClose: () => void;
  onSuccess: () => void;
}

interface ParsedRow {
  rowIndex: number;
  customerName: string;
  customerMobile: string;
  amount: string;
  linkType: string;
  originalLoanAmount: string;
  brandSlug: string;
  gatewayName: string;
  dueDate: string;
  panNumber: string;
  bankAccount: string;
  executiveName: string;
  loanOrderNumber: string;
  description: string;
  allowPartialPayment: string;
  valid: boolean;
  error?: string;
}

const SAMPLE_CSV_CONTENT = `customerName,customerMobile,amount,linkType,originalLoanAmount,brandSlug,gatewayName,dueDate,panNumber,bankAccount,executiveName,loanOrderNumber,description,allowPartialPayment
Rahul Sharma,9876543210,4500,standard,4500,samvit,Manual UPI,2026-11-20,ABCDE1234F,SBIN0001234-8821,Amit Verma,LN-10021,Overdue EMI Installment,true
Priya Patel,9811223344,3000,settlement,5500,samvit,Manual UPI,2026-11-18,FGHIJ5678K,HDFC0004412-9910,Neha Singh,LN-10022,Approved One-Time Settlement,false`;

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseSpreadsheetText(raw: string): ParsedRow[] {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const first = lines[0];
  const delimiter = first.includes('\t') ? '\t' : ',';
  const headers = splitDelimitedLine(first, delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]/g, '')
  );

  const headerMap: Record<string, string> = {
    customername: 'customerName',
    fullname: 'customerName',
    name: 'customerName',
    customermobile: 'customerMobile',
    mobile: 'customerMobile',
    phone: 'customerMobile',
    amount: 'amount',
    payableamount: 'amount',
    linktype: 'linkType',
    type: 'linkType',
    originalloanamount: 'originalLoanAmount',
    originalloan: 'originalLoanAmount',
    brandslug: 'brandSlug',
    brandname: 'brandSlug',
    brand: 'brandSlug',
    gatewayname: 'gatewayName',
    gateway: 'gatewayName',
    duedate: 'dueDate',
    pannumber: 'panNumber',
    pan: 'panNumber',
    bankaccount: 'bankAccount',
    executivename: 'executiveName',
    executive: 'executiveName',
    loanordernumber: 'loanOrderNumber',
    loanno: 'loanOrderNumber',
    description: 'description',
    allowpartialpayment: 'allowPartialPayment',
    partial: 'allowPartialPayment',
  };

  const hasHeader = headers.some((h) => Boolean(headerMap[h]));
  const startIdx = hasHeader ? 1 : 0;
  const colNames = hasHeader
    ? headers.map((h) => headerMap[h] || h)
    : [
        'customerName',
        'customerMobile',
        'amount',
        'linkType',
        'originalLoanAmount',
        'brandSlug',
        'gatewayName',
        'dueDate',
        'panNumber',
        'bankAccount',
        'executiveName',
        'loanOrderNumber',
        'description',
        'allowPartialPayment',
      ];

  const rows: ParsedRow[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cells = splitDelimitedLine(lines[i], delimiter);
    const obj: Record<string, string> = {};
    colNames.forEach((key, idx) => {
      obj[key] = (cells[idx] || '').trim();
    });

    const amt = parseFloat(obj.amount || '0');
    const mobileClean = (obj.customerMobile || '').replace(/\D/g, '');
    let err = '';
    if (!obj.customerName) err = 'Missing customerName';
    else if (mobileClean.length < 10) err = 'Invalid mobile number';
    else if (!Number.isFinite(amt) || amt <= 0) err = 'Amount must be > 0';

    rows.push({
      rowIndex: i + 1,
      customerName: obj.customerName || '',
      customerMobile: obj.customerMobile || '',
      amount: obj.amount || '',
      linkType: (obj.linkType || 'standard').toLowerCase() === 'settlement' ? 'settlement' : 'standard',
      originalLoanAmount: obj.originalLoanAmount || obj.amount || '',
      brandSlug: obj.brandSlug || '',
      gatewayName: obj.gatewayName || '',
      dueDate: obj.dueDate || '',
      panNumber: obj.panNumber || '',
      bankAccount: obj.bankAccount || '',
      executiveName: obj.executiveName || '',
      loanOrderNumber: obj.loanOrderNumber || '',
      description: obj.description || '',
      allowPartialPayment: obj.allowPartialPayment || 'false',
      valid: !err,
      error: err || undefined,
    });
  }
  return rows;
}

export const BulkUploadLinksModal: React.FC<BulkUploadLinksModalProps> = ({
  brands,
  gateways,
  onClose,
  onSuccess,
}) => {
  const [rawText, setRawText] = useState('');
  const [defaultBrandId, setDefaultBrandId] = useState(
    brands.find((b) => b.isActive)?.id || brands[0]?.id || ''
  );
  const [defaultGatewayId, setDefaultGatewayId] = useState(
    gateways.find((g) => g.isActive && g.adapter === 'manual')?.id ||
      gateways.find((g) => g.isActive)?.id ||
      ''
  );
  const [defaultExpiryHours, setDefaultExpiryHours] = useState(72);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [resultData, setResultData] = useState<{
    createdCount: number;
    failedCount: number;
    created: any[];
    errors: any[];
  } | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const parsedRows = useMemo(() => parseSpreadsheetText(rawText), [rawText]);
  const validRows = useMemo(() => parsedRows.filter((r) => r.valid), [parsedRows]);

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV_CONTENT], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample_bulk_payment_links.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawText(reader.result);
        setResultData(null);
        setErrorMsg('');
      }
    };
    reader.readAsText(file);
  };

  const handleGenerate = async () => {
    if (validRows.length === 0) {
      setErrorMsg('Please paste or upload at least one valid row.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await api.bulkCreatePaymentLinks({
        rows: validRows,
        defaultBrandId,
        defaultGatewayAccountId: defaultGatewayId,
        defaultExpiresInHours: defaultExpiryHours,
      });
      setResultData({
        createdCount: res.createdCount,
        failedCount: res.failedCount,
        created: res.created || [],
        errors: res.errors || [],
      });
      onSuccess();
    } catch (err: any) {
      setErrorMsg(err.message || 'Bulk creation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyLink = (text: string, idx: number) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet size={18} className="text-teal-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Bulk CSV / Excel Link Generator</h2>
              <p className="text-xs text-slate-500">
                Upload a CSV file or paste rows directly from Excel / Google Sheets (up to 500 links per batch).
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Sample Format Guide Box */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <Table2 size={14} className="text-teal-600" />
                Required & Optional Column Sample Format
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRawText(SAMPLE_CSV_CONTENT)}
                  className="px-2.5 py-1 text-[11px] font-semibold border border-slate-200 bg-white rounded-md hover:bg-slate-100 cursor-pointer"
                >
                  Load Sample Rows
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 text-white rounded-md hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download size={12} /> Download Sample CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-semibold">customerName*</th>
                    <th className="px-3 py-2 font-semibold">customerMobile*</th>
                    <th className="px-3 py-2 font-semibold">amount*</th>
                    <th className="px-3 py-2 font-semibold">linkType</th>
                    <th className="px-3 py-2 font-semibold">originalLoanAmount</th>
                    <th className="px-3 py-2 font-semibold">brandSlug</th>
                    <th className="px-3 py-2 font-semibold">dueDate</th>
                    <th className="px-3 py-2 font-semibold">panNumber</th>
                    <th className="px-3 py-2 font-semibold">allowPartialPayment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-slate-700">
                  <tr>
                    <td className="px-3 py-1.5">Rahul Sharma</td>
                    <td className="px-3 py-1.5">9876543210</td>
                    <td className="px-3 py-1.5">4500</td>
                    <td className="px-3 py-1.5">standard</td>
                    <td className="px-3 py-1.5">4500</td>
                    <td className="px-3 py-1.5">samvit</td>
                    <td className="px-3 py-1.5">2026-11-20</td>
                    <td className="px-3 py-1.5">ABCDE1234F</td>
                    <td className="px-3 py-1.5">true</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Priya Patel</td>
                    <td className="px-3 py-1.5">9811223344</td>
                    <td className="px-3 py-1.5">3000</td>
                    <td className="px-3 py-1.5">settlement</td>
                    <td className="px-3 py-1.5">5500</td>
                    <td className="px-3 py-1.5">samvit</td>
                    <td className="px-3 py-1.5">2026-11-18</td>
                    <td className="px-3 py-1.5">FGHIJ5678K</td>
                    <td className="px-3 py-1.5">false</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Default Fallbacks */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Brand (if omitted)</label>
              <select
                value={defaultBrandId}
                onChange={(e) => setDefaultBrandId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.slug})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Gateway (if omitted)</label>
              <select
                value={defaultGatewayId}
                onChange={(e) => setDefaultGatewayId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
              >
                {gateways.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.adapter})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Default Expiry (Hours)</label>
              <input
                type="number"
                min={1}
                value={defaultExpiryHours}
                onChange={(e) => setDefaultExpiryHours(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg tabular-nums"
              />
            </div>
          </div>

          {/* File Upload + Paste Box */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700">
                Paste CSV / Tab-Separated Excel Data or Upload .CSV File
              </label>
              <label className="px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 inline-flex items-center gap-1.5 cursor-pointer">
                <Upload size={13} /> Choose .CSV File
                <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setResultData(null);
              }}
              placeholder="Paste rows copied directly from Excel / Google Sheets or CSV text here..."
              className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-xl"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle size={14} /> {errorMsg}
            </div>
          )}

          {/* Live Validation Preview */}
          {parsedRows.length > 0 && !resultData && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  Validation Preview ({parsedRows.length} rows detected)
                </span>
                <div className="flex items-center gap-3 font-semibold tabular-nums">
                  <span className="text-emerald-700">Valid: {validRows.length}</span>
                  <span className="text-rose-600">Invalid: {parsedRows.length - validRows.length}</span>
                </div>
              </div>
              <div className="max-h-52 overflow-y-auto overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Customer</th>
                      <th className="px-3 py-2">Mobile</th>
                      <th className="px-3 py-2">Amount</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Due Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.slice(0, 100).map((r) => (
                      <tr key={r.rowIndex} className={r.valid ? '' : 'bg-rose-50/50'}>
                        <td className="px-3 py-2 tabular-nums text-slate-400">{r.rowIndex}</td>
                        <td className="px-3 py-2">
                          {r.valid ? (
                            <span className="text-emerald-700 font-semibold">Ready</span>
                          ) : (
                            <span className="text-rose-700 font-semibold">{r.error}</span>
                          )}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-900">{r.customerName || '—'}</td>
                        <td className="px-3 py-2 font-mono">{r.customerMobile || '—'}</td>
                        <td className="px-3 py-2 font-mono tabular-nums">₹{r.amount || '0'}</td>
                        <td className="px-3 py-2 uppercase text-[10px] font-bold">{r.linkType}</td>
                        <td className="px-3 py-2 font-mono">{r.dueDate || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Created Batch Summary */}
          {resultData && (
            <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                <CheckCircle2 size={16} className="text-emerald-600" />
                Batch Complete: {resultData.createdCount} Links Generated ({resultData.failedCount} Failed)
              </div>
              <div className="max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
                {resultData.created.map((item, idx) => {
                  const fullUrl = `${window.location.origin}${item.publicUrl}`;
                  const shortUrl = item.shortUrl ? `${window.location.origin}${item.shortUrl}` : fullUrl;
                  return (
                    <div key={item.token} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900">{item.customerName}</span>
                        <span className="ml-2 font-mono text-slate-500">₹{item.amountFormatted}</span>
                        <span className="ml-2 font-mono text-[11px] text-teal-700">{item.shortUrl || item.publicUrl}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => copyLink(shortUrl, idx)}
                        className="px-2.5 py-1 text-[11px] font-semibold border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedIdx === idx ? <Check size={12} className="text-emerald-600" /> : <Copy size={12} />}
                        {copiedIdx === idx ? 'Copied' : 'Copy Short URL'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <span className="text-xs text-slate-500 tabular-nums">
            {validRows.length > 0 ? `${validRows.length} valid rows queued` : 'Paste or upload CSV to start'}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Close
            </button>
            {!resultData && (
              <button
                type="button"
                disabled={submitting || validRows.length === 0}
                onClick={handleGenerate}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {submitting ? 'Generating Batch...' : `Generate ${validRows.length} Links`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
