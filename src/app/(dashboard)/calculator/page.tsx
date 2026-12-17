'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Calculator,
  ClipboardCopy,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useCan } from '@/hooks/use-can';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  computeTotals,
  CARD_FEE_PERCENT,
  formatBRL,
  lineTotal,
  servicePrice,
  quoteToText,
  type DiscountType,
  type QuoteLine,
} from '@/lib/calculator/totals';

interface ServiceItem {
  id: string;
  account_id: string;
  name: string;
  description: string | null;
  unit: string;
  price: number;
  part_cost: number;
  delivery_cost: number;
  card_fee_percent: number;
  card_fee_value: number;
  active: boolean;
}

interface SavedQuote {
  id: string;
  contact_id: string | null;
  client_name: string | null;
  items: QuoteLine[];
  subtotal: number;
  discount_type: DiscountType;
  discount: number;
  total: number;
  notes: string | null;
  created_at: string;
}

interface ContactOption {
  id: string;
  name: string | null;
  phone: string;
}

type Tab = 'calculator' | 'services' | 'quotes';

const emptyServiceForm = { id: '', name: '', description: '', partCost: '', deliveryCost: '' };

const selectClass =
  'h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring dark:bg-input/30';

function contactLabel(c: ContactOption): string {
  return c.name ? `${c.name} (${c.phone})` : c.phone;
}

function toNumber(v: string | number): number {
  if (typeof v === 'number') return v;
  const n = parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export default function CalculatorPage() {
  const supabase = createClient();
  const { accountId } = useAuth();
  const canEdit = useCan('send-messages');

  const [tab, setTab] = useState<Tab>('calculator');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Calculator state
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [lines, setLines] = useState<QuoteLine[]>([]);
  const [pickServiceId, setPickServiceId] = useState('');
  const [pickQty, setPickQty] = useState('1');
  const [clientName, setClientName] = useState('');
  const [contactId, setContactId] = useState<string | null>(null);
  const [discountType, setDiscountType] = useState<DiscountType>('percent');
  const [discount, setDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Service form
  const [serviceForm, setServiceForm] = useState(emptyServiceForm);
  const [savingService, setSavingService] = useState(false);

  const load = useCallback(async () => {
    if (!accountId) return;
    setLoading(true);
    const [s, q, c] = await Promise.all([
      supabase
        .from('service_items')
        .select('*')
        .eq('account_id', accountId)
        .order('name'),
      supabase
        .from('service_quotes')
        .select('*')
        .eq('account_id', accountId)
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('contacts')
        .select('id, name, phone')
        .eq('account_id', accountId)
        .order('name')
        .limit(1000),
    ]);
    if (s.error) toast.error(`Erro ao carregar serviços: ${s.error.message}`);
    if (q.error) toast.error(`Erro ao carregar orçamentos: ${q.error.message}`);
    setServices(
      (s.data ?? []).map((r) => ({
        ...r,
        price: Number(r.price),
        part_cost: Number(r.part_cost ?? 0),
        delivery_cost: Number(r.delivery_cost ?? 0),
        card_fee_percent: Number(r.card_fee_percent ?? CARD_FEE_PERCENT),
        card_fee_value: Number(r.card_fee_value ?? 0),
      })) as ServiceItem[],
    );
    setQuotes(
      (q.data ?? []).map((r) => ({
        ...r,
        subtotal: Number(r.subtotal),
        discount: Number(r.discount),
        total: Number(r.total),
      })) as SavedQuote[],
    );
    setContacts((c.data ?? []) as ContactOption[]);
    setLoading(false);
  }, [accountId, supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const activeServices = useMemo(() => services.filter((s) => s.active), [services]);
  const serviceCalc = servicePrice(
    toNumber(serviceForm.partCost),
    toNumber(serviceForm.deliveryCost),
  );
  const totals = useMemo(
    () => computeTotals(lines, discountType, toNumber(discount)),
    [lines, discountType, discount],
  );

  // ── Calculator actions ──────────────────────────────────────────
  function addLine() {
    const svc = services.find((s) => s.id === pickServiceId);
    if (!svc) {
      toast.error('Escolha um serviço');
      return;
    }
    const qty = toNumber(pickQty) || 1;
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.service_id === svc.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + qty };
        return next;
      }
      return [
        ...prev,
        { service_id: svc.id, name: svc.name, unit: svc.unit, price: svc.price, quantity: qty },
      ];
    });
    setPickQty('1');
  }

  function addCustomLine() {
    setLines((prev) => [
      ...prev,
      { service_id: null, name: 'Item avulso', unit: 'un', price: 0, quantity: 1 },
    ]);
  }

  function updateLine(i: number, patch: Partial<QuoteLine>) {
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }

  function resetCalculator() {
    setEditingQuoteId(null);
    setLines([]);
    setClientName('');
    setContactId(null);
    setDiscountType('percent');
    setDiscount('0');
    setNotes('');
  }

  function onClientChange(value: string) {
    setClientName(value);
    const match = contacts.find(
      (c) => contactLabel(c).toLowerCase() === value.trim().toLowerCase(),
    );
    setContactId(match ? match.id : null);
    if (match) setClientName(match.name || match.phone);
  }

  async function saveQuote() {
    if (!accountId) return;
    if (lines.length === 0) {
      toast.error('Adicione pelo menos um serviço');
      return;
    }
    setSaving(true);
    const payload = {
      account_id: accountId,
      contact_id: contactId,
      client_name: clientName.trim() || null,
      items: lines.map((l) => ({ ...l, quantity: toNumber(l.quantity), price: toNumber(l.price) })),
      subtotal: totals.subtotal,
      discount_type: discountType,
      discount: toNumber(discount),
      total: totals.total,
      notes: notes.trim() || null,
    };
    const res = editingQuoteId
      ? await supabase.from('service_quotes').update(payload).eq('id', editingQuoteId)
      : await supabase.from('service_quotes').insert(payload);
    setSaving(false);
    if (res.error) {
      toast.error(`Erro ao salvar: ${res.error.message}`);
      return;
    }
    toast.success(editingQuoteId ? 'Orçamento atualizado' : 'Orçamento salvo');
    resetCalculator();
    load();
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Texto copiado. Cole no WhatsApp.');
    } catch {
      toast.error('Não foi possível copiar');
    }
  }

  function openQuote(q: SavedQuote) {
    setEditingQuoteId(q.id);
    setLines(q.items ?? []);
    setClientName(q.client_name ?? '');
    setContactId(q.contact_id);
    setDiscountType(q.discount_type);
    setDiscount(String(q.discount));
    setNotes(q.notes ?? '');
    setTab('calculator');
  }

  async function deleteQuote(id: string) {
    if (!window.confirm('Excluir este orçamento?')) return;
    const { error } = await supabase.from('service_quotes').delete().eq('id', id);
    if (error) {
      toast.error(`Erro ao excluir: ${error.message}`);
      return;
    }
    if (editingQuoteId === id) resetCalculator();
    toast.success('Orçamento excluído');
    load();
  }

  // ── Service catalogue actions ───────────────────────────────────
  async function saveService() {
    if (!accountId) return;
    if (!serviceForm.name.trim()) {
      toast.error('Informe o nome do serviço');
      return;
    }
    setSavingService(true);
    const payload = {
      account_id: accountId,
      name: serviceForm.name.trim(),
      description: serviceForm.description.trim() || null,
      unit: 'un',
      part_cost: Math.max(0, toNumber(serviceForm.partCost)),
      delivery_cost: Math.max(0, toNumber(serviceForm.deliveryCost)),
      card_fee_percent: CARD_FEE_PERCENT,
      card_fee_value: serviceCalc.fee,
      price: serviceCalc.final,
    };
    const res = serviceForm.id
      ? await supabase.from('service_items').update(payload).eq('id', serviceForm.id)
      : await supabase.from('service_items').insert(payload);
    setSavingService(false);
    if (res.error) {
      toast.error(`Erro ao salvar serviço: ${res.error.message}`);
      return;
    }
    toast.success(serviceForm.id ? 'Serviço atualizado' : 'Serviço cadastrado');
    setServiceForm(emptyServiceForm);
    load();
  }

  async function toggleService(s: ServiceItem) {
    const { error } = await supabase
      .from('service_items')
      .update({ active: !s.active })
      .eq('id', s.id);
    if (error) toast.error(error.message);
    else load();
  }

  async function deleteService(s: ServiceItem) {
    if (!window.confirm(`Excluir o serviço "${s.name}"?`)) return;
    const { error } = await supabase.from('service_items').delete().eq('id', s.id);
    if (error) toast.error(error.message);
    else {
      toast.success('Serviço excluído');
      load();
    }
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <Calculator className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Calculadora de serviços
        </h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Monte orçamentos com seus serviços e salve tudo no banco.
      </p>

      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="mt-6">
        <TabsList>
          <TabsTrigger value="calculator">
            <Calculator className="mr-1.5 h-4 w-4" /> Calculadora
          </TabsTrigger>
          <TabsTrigger value="services">
            <Wrench className="mr-1.5 h-4 w-4" /> Serviços
          </TabsTrigger>
          <TabsTrigger value="quotes">
            <FileText className="mr-1.5 h-4 w-4" /> Orçamentos ({quotes.length})
          </TabsTrigger>
        </TabsList>

        {loading ? (
          <div className="mt-10 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            {/* ── Calculator ─────────────────────────────────── */}
            <TabsContent value="calculator" className="mt-4">
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="space-y-4 lg:col-span-2">
                  <section className="rounded-xl border border-border bg-card p-4">
                    <h2 className="mb-3 text-sm font-semibold">Adicionar serviço</h2>
                    {activeServices.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Nenhum serviço cadastrado.{' '}
                        <button
                          className="text-primary underline"
                          onClick={() => setTab('services')}
                        >
                          Cadastre na aba Serviços
                        </button>
                        .
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[200px] flex-1">
                          <label className="mb-1 block text-xs text-muted-foreground">
                            Serviço
                          </label>
                          <select
                            className={selectClass}
                            value={pickServiceId}
                            onChange={(e) => setPickServiceId(e.target.value)}
                          >
                            <option value="">Selecione…</option>
                            {activeServices.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} — {formatBRL(s.price)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="w-24">
                          <label className="mb-1 block text-xs text-muted-foreground">
                            Qtd.
                          </label>
                          <Input
                            inputMode="decimal"
                            value={pickQty}
                            onChange={(e) => setPickQty(e.target.value)}
                          />
                        </div>
                        <Button onClick={addLine}>
                          <Plus className="h-4 w-4" /> Adicionar
                        </Button>
                      </div>
                    )}
                    <Button variant="ghost" size="sm" className="mt-2" onClick={addCustomLine}>
                      <Plus className="h-3.5 w-3.5" /> Item avulso
                    </Button>
                  </section>

                  <section className="rounded-xl border border-border bg-card p-4">
                    <h2 className="mb-3 text-sm font-semibold">Itens do orçamento</h2>
                    {lines.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Nenhum item ainda.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead className="text-left text-xs text-muted-foreground">
                            <tr>
                              <th className="pb-2 font-medium">Serviço</th>
                              <th className="pb-2 font-medium">Qtd.</th>
                              <th className="pb-2 font-medium">Preço unit.</th>
                              <th className="pb-2 text-right font-medium">Total</th>
                              <th />
                            </tr>
                          </thead>
                          <tbody>
                            {lines.map((l, i) => (
                              <tr key={i} className="border-t border-border">
                                <td className="py-2 pr-2">
                                  <Input
                                    value={l.name}
                                    onChange={(e) => updateLine(i, { name: e.target.value })}
                                  />
                                </td>
                                <td className="w-24 py-2 pr-2">
                                  <Input
                                    inputMode="decimal"
                                    value={String(l.quantity)}
                                    onChange={(e) =>
                                      updateLine(i, { quantity: toNumber(e.target.value) })
                                    }
                                  />
                                </td>
                                <td className="w-32 py-2 pr-2">
                                  <Input
                                    inputMode="decimal"
                                    value={String(l.price)}
                                    onChange={(e) =>
                                      updateLine(i, { price: toNumber(e.target.value) })
                                    }
                                  />
                                </td>
                                <td className="py-2 text-right font-medium whitespace-nowrap">
                                  {formatBRL(lineTotal(l))}
                                </td>
                                <td className="w-10 py-2 text-right">
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label="Remover"
                                    onClick={() =>
                                      setLines((prev) => prev.filter((_, idx) => idx !== i))
                                    }
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </div>

                <aside className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <h2 className="text-sm font-semibold">
                    {editingQuoteId ? 'Editando orçamento' : 'Resumo'}
                  </h2>
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">
                      Cliente (nome ou contato)
                    </label>
                    <Input
                      list="calc-contacts"
                      value={clientName}
                      placeholder="Digite ou escolha um contato"
                      onChange={(e) => onClientChange(e.target.value)}
                    />
                    <datalist id="calc-contacts">
                      {contacts.map((c) => (
                        <option key={c.id} value={contactLabel(c)} />
                      ))}
                    </datalist>
                    {contactId && (
                      <p className="mt-1 text-xs text-primary">Vinculado ao contato do CRM</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <div className="w-28">
                      <label className="mb-1 block text-xs text-muted-foreground">
                        Desconto
                      </label>
                      <select
                        className={selectClass}
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                      >
                        <option value="percent">%</option>
                        <option value="value">R$</option>
                      </select>
                    </div>
                    <div className="flex-1">
                      <label className="mb-1 block text-xs text-muted-foreground">Valor</label>
                      <Input
                        inputMode="decimal"
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">
                      Observações
                    </label>
                    <Textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Prazo, forma de pagamento…"
                    />
                  </div>

                  <dl className="space-y-1 border-t border-border pt-3 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Subtotal</dt>
                      <dd>{formatBRL(totals.subtotal)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Desconto</dt>
                      <dd>-{formatBRL(totals.discountValue)}</dd>
                    </div>
                    <div className="flex justify-between pt-1 text-lg font-bold">
                      <dt>Total</dt>
                      <dd className="text-primary">{formatBRL(totals.total)}</dd>
                    </div>
                  </dl>

                  <div className="flex flex-col gap-2 pt-2">
                    <Button onClick={saveQuote} disabled={saving || !canEdit}>
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      {editingQuoteId ? 'Atualizar orçamento' : 'Salvar orçamento'}
                    </Button>
                    <Button
                      variant="outline"
                      disabled={lines.length === 0}
                      onClick={() =>
                        copyText(
                          quoteToText({
                            clientName,
                            lines,
                            discountType,
                            discount: toNumber(discount),
                            notes,
                          }),
                        )
                      }
                    >
                      <ClipboardCopy className="h-4 w-4" /> Copiar para WhatsApp
                    </Button>
                    <Button variant="ghost" onClick={resetCalculator}>
                      Limpar
                    </Button>
                  </div>
                </aside>
              </div>
            </TabsContent>

            {/* ── Services catalogue ─────────────────────────── */}
            <TabsContent value="services" className="mt-4">
              <div className="grid gap-4 lg:grid-cols-3">
                <section className="space-y-3 rounded-xl border border-border bg-card p-4">
                  <h2 className="text-sm font-semibold">
                    {serviceForm.id ? 'Editar serviço' : 'Novo serviço'}
                  </h2>
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">Nome</label>
                    <Input
                      value={serviceForm.name}
                      onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">Descrição</label>
                    <Input
                      value={serviceForm.description}
                      onChange={(e) =>
                        setServiceForm({ ...serviceForm, description: e.target.value })
                      }
                    />
                  </div>
                  <div className="flex gap-2">
                    <div className="flex-1">
                      <label className="mb-1 block text-xs text-muted-foreground">
                        Valor da Peça (R$)
                      </label>
                      <Input
                        inputMode="decimal"
                        value={serviceForm.partCost}
                        placeholder="0,00"
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, partCost: e.target.value })
                        }
                      />
                    </div>
                    <div className="flex-1">
                      <label className="mb-1 block text-xs text-muted-foreground">
                        Valor Motoboy (R$)
                      </label>
                      <Input
                        inputMode="decimal"
                        value={serviceForm.deliveryCost}
                        placeholder="0,00"
                        onChange={(e) =>
                          setServiceForm({ ...serviceForm, deliveryCost: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <dl className="space-y-1 rounded-lg border border-border bg-muted/40 p-3 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">Peça + Motoboy</dt>
                      <dd>{formatBRL(serviceCalc.base)}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">
                        Taxa cartão ({CARD_FEE_PERCENT.toLocaleString('pt-BR')}%)
                      </dt>
                      <dd>{formatBRL(serviceCalc.fee)}</dd>
                    </div>
                    <div className="flex justify-between pt-1 text-base font-bold">
                      <dt>Valor final</dt>
                      <dd className="text-primary">{formatBRL(serviceCalc.final)}</dd>
                    </div>
                  </dl>
                  <div className="flex gap-2">
                    <Button onClick={saveService} disabled={savingService || !canEdit}>
                      {savingService ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Salvar
                    </Button>
                    {serviceForm.id && (
                      <Button variant="ghost" onClick={() => setServiceForm(emptyServiceForm)}>
                        Cancelar
                      </Button>
                    )}
                  </div>
                </section>

                <section className="rounded-xl border border-border bg-card p-4 lg:col-span-2">
                  <h2 className="mb-3 text-sm font-semibold">Serviços cadastrados</h2>
                  {services.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum serviço ainda.</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {services.map((s) => (
                        <li key={s.id} className="flex items-center gap-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p
                              className={`truncate text-sm font-medium ${s.active ? '' : 'text-muted-foreground line-through'}`}
                            >
                              {s.name}
                            </p>
                            {s.description && (
                              <p className="truncate text-xs text-muted-foreground">
                                {s.description}
                              </p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Peça {formatBRL(s.part_cost)} · Motoboy{' '}
                              {formatBRL(s.delivery_cost)} · Taxa {formatBRL(s.card_fee_value)}
                            </p>
                          </div>
                          <span className="text-sm font-semibold whitespace-nowrap">
                            {formatBRL(s.price)}
                          </span>
                          <Button variant="ghost" size="sm" onClick={() => toggleService(s)}>
                            {s.active ? 'Desativar' : 'Ativar'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Editar"
                            onClick={() =>
                              setServiceForm({
                                id: s.id,
                                name: s.name,
                                description: s.description ?? '',
                                partCost: String(s.part_cost),
                                deliveryCost: String(s.delivery_cost),
                              })
                            }
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Excluir"
                            onClick={() => deleteService(s)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </TabsContent>

            {/* ── Saved quotes ───────────────────────────────── */}
            <TabsContent value="quotes" className="mt-4">
              <section className="rounded-xl border border-border bg-card p-4">
                {quotes.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum orçamento salvo.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {quotes.map((q) => (
                      <li key={q.id} className="flex flex-wrap items-center gap-3 py-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {q.client_name || 'Sem cliente'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(q.created_at).toLocaleString('pt-BR')} ·{' '}
                            {q.items?.length ?? 0} item(ns)
                          </p>
                        </div>
                        <span className="font-semibold whitespace-nowrap">
                          {formatBRL(q.total)}
                        </span>
                        <Button variant="ghost" size="sm" onClick={() => openQuote(q)}>
                          <Pencil className="h-3.5 w-3.5" /> Abrir
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            copyText(
                              quoteToText({
                                clientName: q.client_name,
                                lines: q.items ?? [],
                                discountType: q.discount_type,
                                discount: q.discount,
                                notes: q.notes,
                              }),
                            )
                          }
                        >
                          <ClipboardCopy className="h-3.5 w-3.5" /> Copiar
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Excluir"
                          onClick={() => deleteQuote(q.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </TabsContent>
          </>
        )}
      </Tabs>
    </div>
  );
}
