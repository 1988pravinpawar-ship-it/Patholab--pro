import React, { useState, useMemo } from 'react';
import { ReagentItem, LabSettings } from '../types/pathology';
import {
  addStoredInventoryItem,
  updateStoredInventoryItem,
  deleteStoredInventoryItem,
  isInventoryItemLowOrOut,
} from '../utils/storage';
import {
  Boxes,
  Plus,
  Trash2,
  Search,
  CheckCircle,
  AlertTriangle,
  ClipboardCheck,
  History,
  Phone,
  Receipt,
  X,
} from 'lucide-react';

interface InventoryManagerProps {
  inventory: ReagentItem[];
  onInventoryChange: (updated: ReagentItem[]) => void;
  settings: LabSettings;
  language: 'mr' | 'en';
}

const CATEGORIES: Array<NonNullable<ReagentItem['category']>> = [
  'Reagents',
  'Tubes',
  'Syringes',
  'Slides',
  'Other Lab Items',
];

export const InventoryManager: React.FC<InventoryManagerProps> = ({
  inventory,
  onInventoryChange,
  settings,
  language,
}) => {
  const isMr = language === 'mr';
  const todayStr = new Date().toISOString().slice(0, 10);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All' | NonNullable<ReagentItem['category']>>('All');
  const [showAddForm, setShowAddForm] = useState(false);

  // Expanded Price History / Verification / Discard Drawer per item
  const [priceHistoryItem, setPriceHistoryItem] = useState<ReagentItem | null>(null);
  const [verifyItem, setVerifyItem] = useState<ReagentItem | null>(null);
  const [countedQty, setCountedQty] = useState<number>(0);
  const [verifyDiscrepancy, setVerifyDiscrepancy] = useState('');
  const [discardItem, setDiscardItem] = useState<ReagentItem | null>(null);
  const [discardQty, setDiscardQty] = useState<number>(1);
  const [discardReason, setDiscardReason] = useState('');

  // New purchase / item form state (Sections 14.1 - 14.4)
  const [name, setName] = useState('');
  const [category, setCategory] = useState<NonNullable<ReagentItem['category']>>('Reagents');
  const [stockStatus, setStockStatus] = useState<'In Stock' | 'Out of Stock'>('In Stock');
  const [supplier, setSupplier] = useState('');
  const [supplierMobile, setSupplierMobile] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(todayStr);
  const [batchNo, setBatchNo] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [quantity, setQuantity] = useState<number | ''>(1);
  const [unit, setUnit] = useState('Kits');
  const [minThreshold] = useState<number | ''>(1);
  const [purchasePrice, setPurchasePrice] = useState<number | ''>(500);
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'UPI' | 'Credit / Pending'>('Cash');
  const [amountPaid, setAmountPaid] = useState<number | ''>('');

  const filteredItems = useMemo(() => {
    return inventory.filter((item) => {
      const cat = item.category || 'Reagents';
      if (categoryFilter !== 'All' && cat !== categoryFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase().trim();
      return (
        item.name.toLowerCase().includes(q) ||
        (item.supplier || '').toLowerCase().includes(q) ||
        (item.billNumber || '').toLowerCase().includes(q) ||
        (item.batchNo || '').toLowerCase().includes(q)
      );
    });
  }, [inventory, categoryFilter, search]);

  const stats = useMemo(() => {
    let outOfStockCount = 0;
    let totalSupplierDue = 0;
    let totalStockValue = 0;

    inventory.forEach((item) => {
      if (isInventoryItemLowOrOut(item)) {
        outOfStockCount++;
      }
      totalSupplierDue += item.pendingSupplierBalance || 0;
      totalStockValue += (item.purchasePrice || 0) * (item.quantity || 0);
    });

    return { outOfStockCount, totalSupplierDue, totalStockValue, totalItems: inventory.length };
  }, [inventory]);

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const qtyNum = Number(quantity) || 1;
    const priceNum = Number(purchasePrice) || 0;
    const totalCost = priceNum * qtyNum;
    const paidNum =
      paymentMethod === 'Credit / Pending'
        ? Number(amountPaid || 0)
        : amountPaid !== ''
        ? Number(amountPaid)
        : totalCost;
    const pendingBal = Math.max(0, totalCost - paidNum);

    const updated = addStoredInventoryItem({
      name: name.trim(),
      category,
      stockStatus,
      supplier: supplier.trim() || 'Local Distributor',
      supplierMobile: supplierMobile.trim() || undefined,
      billNumber: billNumber.trim() || undefined,
      purchaseDate: purchaseDate || todayStr,
      batchNo: batchNo.trim() || 'BT-' + Math.floor(Math.random() * 10000),
      expiryDate: settings.enableExpiryTracking ? expiryDate || '2027-12-31' : expiryDate || '',
      quantity: qtyNum,
      unit: unit.trim() || 'Kits',
      minThreshold: Number(minThreshold) || 1,
      purchasePrice: priceNum,
      paymentMethod,
      amountPaid: paidNum,
      pendingSupplierBalance: pendingBal,
      priceHistory: [
        {
          date: purchaseDate || todayStr,
          supplier: supplier.trim() || 'Local Distributor',
          billNumber: billNumber.trim() || undefined,
          quantity: qtyNum,
          packPrice: priceNum,
        },
      ],
    });

    onInventoryChange(updated);
    setName('');
    setSupplier('');
    setSupplierMobile('');
    setBillNumber('');
    setBatchNo('');
    setExpiryDate('');
    setQuantity(1);
    setPurchasePrice(500);
    setAmountPaid('');
    setShowAddForm(false);
  };

  const handleToggleStockStatus = (item: ReagentItem) => {
    const currentStatus = item.stockStatus || (item.quantity <= 0 ? 'Out of Stock' : 'In Stock');
    const nextStatus: 'In Stock' | 'Out of Stock' = currentStatus === 'In Stock' ? 'Out of Stock' : 'In Stock';
    const updated = updateStoredInventoryItem({ ...item, stockStatus: nextStatus });
    onInventoryChange(updated);
  };

  const handleAdjustQuantity = (item: ReagentItem, delta: number) => {
    const newQty = Math.max(0, item.quantity + delta);
    const updated = updateStoredInventoryItem({
      ...item,
      quantity: newQty,
      stockStatus: newQty === 0 ? 'Out of Stock' : 'In Stock',
    });
    onInventoryChange(updated);
  };

  const handlePaySupplierBalance = (item: ReagentItem) => {
    const updated = updateStoredInventoryItem({
      ...item,
      amountPaid: (item.amountPaid || 0) + (item.pendingSupplierBalance || 0),
      pendingSupplierBalance: 0,
      paymentMethod: 'Cash',
    });
    onInventoryChange(updated);
  };

  const handleSavePhysicalVerification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyItem) return;
    const updated = updateStoredInventoryItem({
      ...verifyItem,
      countedQuantity: countedQty,
      quantity: countedQty,
      stockStatus: countedQty === 0 ? 'Out of Stock' : 'In Stock',
      lastVerifiedDate: todayStr,
      verificationDiscrepancy:
        verifyDiscrepancy.trim() ||
        (countedQty !== verifyItem.quantity ? `System ${verifyItem.quantity} vs Physical ${countedQty}` : 'Matched'),
    });
    onInventoryChange(updated);
    setVerifyItem(null);
    setVerifyDiscrepancy('');
  };

  const handleSaveDiscard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!discardItem || !discardReason.trim()) return;
    const newQty = Math.max(0, discardItem.quantity - discardQty);
    const updated = updateStoredInventoryItem({
      ...discardItem,
      quantity: newQty,
      stockStatus: newQty === 0 ? 'Out of Stock' : discardItem.stockStatus || 'In Stock',
      discardHistory: [
        {
          id: `dsc-${Date.now()}`,
          date: todayStr,
          quantity: discardQty,
          reason: discardReason.trim(),
        },
        ...(discardItem.discardHistory || []),
      ],
    });
    onInventoryChange(updated);
    setDiscardItem(null);
    setDiscardReason('');
  };

  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);

  const handleDeleteItem = (id: string) => {
    const updated = deleteStoredInventoryItem(id);
    onInventoryChange(updated);
    setConfirmDeleteItemId(null);
  };

  return (
    <div className="space-y-3.5">
      {/* 1. Header Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl shadow-xs border border-[#D4DEE6] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-[#17324D] text-white rounded-xl shadow-xs shrink-0">
            <Boxes className="w-5 h-5 text-teal-300" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#263746] tracking-tight">
              {isMr ? 'व्यावहारिक इन्व्हेंटरी व सप्लायर बिलिंग (SRD 14)' : 'Practical Lab Inventory & Supplier Tracking (SRD 14)'}
            </h2>
            <p className="text-sm text-[#4B5563] font-medium">
              {settings.labName} •{' '}
              {isMr
                ? 'In Stock / Out of Stock टॉगल, सप्लायर बिल/बाकी, किंमत इतिहास व प्रत्यक्ष पडताळणी'
                : 'In/Out Stock toggle, supplier balance, price history & physical verification'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAddForm(!showAddForm)}
          className="min-h-[46px] flex items-center gap-2 px-4 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-bold rounded-xl transition cursor-pointer shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>{isMr ? '+ नवीन खरेदी / वस्तू जोडा' : '+ Add Purchase / Stock Item'}</span>
        </button>
      </div>

      {/* 2. Stock Health KPI Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <span className="text-sm font-bold text-[#4B5563]">{isMr ? 'एकूण वस्तू (Items)' : 'Total Items'}</span>
          <div className="text-2xl font-black text-[#263746] mt-1 font-mono">{stats.totalItems}</div>
          <div className="text-sm text-[#4B5563] mt-0.5">5 Lab Categories</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <span className="text-sm font-bold text-[#4B5563]">{isMr ? 'Out of Stock / कमी' : 'Low / Out of Stock'}</span>
          <div className={`text-2xl font-black mt-1 font-mono ${stats.outOfStockCount > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'}`}>
            {stats.outOfStockCount}
          </div>
          <div className="text-sm text-[#4B5563] mt-0.5">{isMr ? 'मागणी आवश्यक' : 'reorder needed'}</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <span className="text-sm font-bold text-[#4B5563]">{isMr ? 'सप्लायर उधारी बाकी' : 'Supplier Balance Due'}</span>
          <div className={`text-2xl font-black mt-1 font-mono ${stats.totalSupplierDue > 0 ? 'text-[#92400E]' : 'text-[#166534]'}`}>
            ₹{stats.totalSupplierDue}
          </div>
          <div className="text-sm text-[#4B5563] mt-0.5">{isMr ? 'देणे बाकी (14.3)' : 'pending credit'}</div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#D4DEE6] shadow-2xs">
          <span className="text-sm font-bold text-[#4B5563]">{isMr ? 'स्टॉक एकूण मूल्य' : 'Stock Value'}</span>
          <div className="text-2xl font-black text-[#17324D] mt-1 font-mono">₹{stats.totalStockValue}</div>
          <div className="text-sm text-[#4B5563] mt-0.5">
            {settings.enableExpiryTracking ? 'Expiry Tracking ON' : 'Per-Test Deduction OFF (14.5)'}
          </div>
        </div>
      </div>

      {/* 3. Add Purchase / Item Form */}
      {showAddForm && (
        <form onSubmit={handleAddItem} className="bg-white p-4 rounded-xl border border-[#BFDBFE] shadow-md space-y-3 text-base">
          <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2">
            <h3 className="font-extrabold text-base sm:text-lg text-[#17324D] flex items-center gap-2">
              <Plus className="w-5 h-5 text-[#0F766E]" />
              <span>{isMr ? 'नवीन इन्व्हेंटरी खरेदी व सप्लायर बिल नोंद' : 'Record New Inventory Purchase'}</span>
            </h3>
            <button type="button" onClick={() => setShowAddForm(false)} className="min-h-[38px] px-3 text-sm font-bold text-[#4B5563] hover:text-[#B91C1C] cursor-pointer">
              {isMr ? 'बंद करा' : 'Close'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'वस्तूचे नाव:*' : 'Item Name:*'}</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="उदा. EDTA Tubes, Bilirubin Kit"
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
              />
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'प्रवर्ग (Category):' : 'Category:'}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NonNullable<ReagentItem['category']>)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'सप्लायर नाव:' : 'Supplier:'}</label>
              <input
                type="text"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="MedTech / Erba..."
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
              />
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'सप्लायर मोबाईल:' : 'Supplier Mobile:'}</label>
              <input
                type="text"
                value={supplierMobile}
                onChange={(e) => setSupplierMobile(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
              />
            </div>

            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'खरेदी बिल क्र.:' : 'Bill Number:'}</label>
              <input
                type="text"
                value={billNumber}
                onChange={(e) => setBillNumber(e.target.value)}
                placeholder="INV-2026-01"
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
              />
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'खरेदी तारीख:' : 'Purchase Date:'}</label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
              />
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'प्रमाण व युनिट:' : 'Quantity & Unit:'}</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value ? Number(e.target.value) : '')}
                  className="w-20 min-h-[44px] px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
                />
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="flex-1 min-h-[44px] px-2.5 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'प्रति युनिट किंमत (₹):' : 'Pack Price (₹):'}</label>
              <input
                type="number"
                min={0}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value ? Number(e.target.value) : '')}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono font-bold text-[#263746]"
              />
            </div>

            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'पेमेंट पद्धत:' : 'Payment Mode:'}</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as 'Cash' | 'UPI' | 'Credit / Pending')}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI / Online</option>
                <option value="Credit / Pending">Credit / उधारी</option>
              </select>
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'दिलेली रक्कम (₹):' : 'Amount Paid (₹):'}</label>
              <input
                type="number"
                min={0}
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value ? Number(e.target.value) : '')}
                placeholder={String((Number(quantity) || 1) * (Number(purchasePrice) || 0))}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-mono text-[#263746]"
              />
            </div>
            <div>
              <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'प्रारंभिक स्थिती:' : 'Stock Status:'}</label>
              <select
                value={stockStatus}
                onChange={(e) => setStockStatus(e.target.value as 'In Stock' | 'Out of Stock')}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base font-bold text-[#263746]"
              >
                <option value="In Stock">In Stock</option>
                <option value="Out of Stock">Out of Stock</option>
              </select>
            </div>
            {settings.enableExpiryTracking && (
              <div>
                <label className="text-[15px] font-bold text-[#263746] block mb-1">{isMr ? 'एक्सपायरी (ऐच्छिक):' : 'Expiry (Optional):'}</label>
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[44px] px-4 py-2 bg-white border border-[#CBD5E1] text-[#263746] font-bold text-sm rounded-xl cursor-pointer"
            >
              {isMr ? 'रद्द' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="min-h-[46px] px-5 py-2 bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-sm rounded-xl shadow-xs cursor-pointer"
            >
              {isMr ? 'स्टॉकमध्ये सेव्ह करा' : 'Save Item'}
            </button>
          </div>
        </form>
      )}

      {/* 4. Category Tabs + Search */}
      <div className="bg-white rounded-xl shadow-xs border border-[#D4DEE6] overflow-hidden">
        <div className="p-3.5 bg-[#F3F6F8] border-b border-[#D4DEE6] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto text-sm font-bold">
            {(['All', ...CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[42px] px-3.5 py-1.5 rounded-xl transition whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#17324D] text-white shadow-xs'
                    : 'bg-white border border-[#CBD5E1] text-[#263746] hover:bg-[#EFF6FF]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-[#4B5563] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isMr ? 'वस्तू, सप्लायर किंवा बिल क्र. शोधा...' : 'Search item, supplier or bill no...'}
              className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-[#CBD5E1] rounded-xl text-base text-[#263746] placeholder:text-[#4B5563]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[15px] border-collapse">
            <thead>
              <tr className="border-b border-[#D4DEE6] text-sm font-bold text-[#263746] bg-[#F3F6F8]">
                <th className="py-3 px-3">{isMr ? 'वस्तू / प्रवर्ग' : 'Item / Category'}</th>
                <th className="py-3 px-3">{isMr ? 'स्थिती' : 'Status'}</th>
                <th className="py-3 px-3">{isMr ? 'सप्लायर व बिल क्र.' : 'Supplier & Bill'}</th>
                <th className="py-3 px-3 text-center">{isMr ? 'साठा (Qty)' : 'Stock Qty'}</th>
                <th className="py-3 px-3 text-right">{isMr ? 'किंमत / उधारी' : 'Price / Due'}</th>
                <th className="py-3 px-3 text-center">{isMr ? 'पडताळणी / कृती' : 'Verify & Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E9EEF2]">
              {filteredItems.map((item) => {
                const status = item.stockStatus || (item.quantity <= 0 ? 'Out of Stock' : 'In Stock');
                const isLow = item.quantity <= item.minThreshold;
                return (
                  <tr key={item.id} className="hover:bg-[#F3F6F8] transition">
                    <td className="py-3 px-3">
                      <div className="font-bold text-[#263746] text-base">{item.name}</div>
                      <div className="flex items-center gap-2 mt-1 text-sm">
                        <span className="px-2 py-0.5 rounded-lg bg-[#F3F6F8] text-[#263746] font-bold border border-[#D4DEE6]">
                          {item.category || 'Reagents'}
                        </span>
                        {isLow && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#FEE2E2] text-[#B91C1C] font-extrabold border border-[#FCA5A5]">
                            Low Stock
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => handleToggleStockStatus(item)}
                        className={`min-h-[42px] px-3 py-1 rounded-xl text-sm font-bold cursor-pointer transition border ${
                          status === 'In Stock'
                            ? 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]'
                            : 'bg-[#FEE2E2] text-[#B91C1C] border-[#FCA5A5]'
                        }`}
                        title="Click to toggle In Stock / Out of Stock"
                      >
                        {status === 'In Stock' ? '✓ In Stock' : '✕ Out of Stock'}
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#263746]">{item.supplier}</div>
                      <div className="text-sm text-[#4B5563] flex items-center gap-2 font-mono">
                        {item.billNumber && (
                          <span>
                            <Receipt className="w-3.5 h-3.5 inline" /> {item.billNumber}
                          </span>
                        )}
                        {item.supplierMobile && (
                          <span>
                            <Phone className="w-3.5 h-3.5 inline" /> {item.supplierMobile}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="inline-flex items-center gap-1.5 bg-[#F3F6F8] px-2 py-1 rounded-xl border border-[#D4DEE6]">
                        <button
                          type="button"
                          onClick={() => handleAdjustQuantity(item, -1)}
                          className="w-8 h-8 bg-white hover:bg-slate-200 border border-[#CBD5E1] rounded-lg font-bold cursor-pointer text-base"
                        >
                          -
                        </button>
                        <span className="font-mono font-black text-[#263746] px-1.5 text-base">{item.quantity}</span>
                        <span className="text-sm text-[#4B5563]">{item.unit}</span>
                        <button
                          type="button"
                          onClick={() => handleAdjustQuantity(item, 1)}
                          className="w-8 h-8 bg-white hover:bg-slate-200 border border-[#CBD5E1] rounded-lg font-bold cursor-pointer text-base"
                        >
                          +
                        </button>
                      </div>
                      {item.lastVerifiedDate && (
                        <div className="text-sm text-[#166534] font-bold mt-1">
                          Verified: {item.lastVerifiedDate}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono">
                      <div className="font-bold text-[#263746] text-base">₹{item.purchasePrice}</div>
                      {(item.pendingSupplierBalance || 0) > 0 && (
                        <div className="flex items-center justify-end gap-1.5 mt-1">
                          <span className="text-sm text-[#B91C1C] font-black">
                            Due: ₹{item.pendingSupplierBalance}
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePaySupplierBalance(item)}
                            className="min-h-[36px] px-2.5 bg-[#0F766E] text-white rounded-lg text-sm font-bold cursor-pointer"
                          >
                            Pay
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setVerifyItem(item);
                            setCountedQty(item.quantity);
                          }}
                          className="min-h-[42px] px-2.5 bg-[#EFF6FF] hover:bg-blue-100 text-[#1D4ED8] rounded-lg border border-[#BFDBFE] cursor-pointer flex items-center"
                          title={isMr ? 'प्रत्यक्ष पडताळणी (Physical Check)' : 'Physical Verification Check'}
                        >
                          <ClipboardCheck className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPriceHistoryItem(item)}
                          className="min-h-[42px] px-2.5 bg-[#F3F6F8] hover:bg-slate-200 text-[#17324D] rounded-lg border border-[#CBD5E1] cursor-pointer flex items-center"
                          title={isMr ? 'किंमत इतिहास (Price History)' : 'Purchase Price History'}
                        >
                          <History className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDiscardItem(item);
                            setDiscardQty(1);
                          }}
                          className="min-h-[42px] px-2.5 bg-[#FEF3C7] hover:bg-amber-200 text-[#92400E] rounded-lg border border-[#FCD34D] cursor-pointer flex items-center"
                          title={isMr ? 'खराब / कालबाह्य वजावट (Discard)' : 'Discard Damaged / Expired'}
                        >
                          <AlertTriangle className="w-4 h-4" />
                        </button>
                        {confirmDeleteItemId === item.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item.id)}
                              className="min-h-[42px] px-3 bg-[#B91C1C] text-white rounded-lg text-sm font-bold cursor-pointer"
                            >
                              {isMr ? 'हटवा' : 'Del'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteItemId(null)}
                              className="min-h-[42px] px-2.5 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-lg text-sm font-bold cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteItemId(item.id)}
                            className="min-h-[42px] px-2.5 bg-[#FEE2E2] hover:bg-red-200 text-[#B91C1C] rounded-lg border border-[#FCA5A5] cursor-pointer flex items-center"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Physical Stock Verification Modal (14.6) */}
      {verifyItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3">
          <form onSubmit={handleSavePhysicalVerification} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 text-base border border-[#D4DEE6] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2.5">
              <h4 className="font-extrabold text-lg text-[#263746]">
                {isMr ? 'प्रत्यक्ष स्टॉक पडताळणी' : 'Physical Stock Verification'}
              </h4>
              <button type="button" onClick={() => setVerifyItem(null)} className="min-h-[38px] px-2 cursor-pointer text-[#4B5563]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="font-bold text-[#263746]">
              {verifyItem.name} (System Qty: {verifyItem.quantity} {verifyItem.unit})
            </p>
            <div>
              <label className="font-bold text-[#263746] text-[15px] block mb-1">
                {isMr ? 'प्रत्यक्ष मोजलेली संख्या:*' : 'Counted Physical Qty:*'}
              </label>
              <input
                type="number"
                min={0}
                required
                value={countedQty}
                onChange={(e) => setCountedQty(Number(e.target.value) || 0)}
                className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl font-mono font-bold text-base text-[#263746]"
              />
            </div>
            <div>
              <label className="font-bold text-[#263746] text-[15px] block mb-1">
                {isMr ? 'फरक / शेरा:' : 'Discrepancy / Notes:'}
              </label>
              <input
                type="text"
                value={verifyDiscrepancy}
                onChange={(e) => setVerifyDiscrepancy(e.target.value)}
                placeholder="Matched / Broken vial..."
                className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setVerifyItem(null)}
                className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-xl font-bold text-sm cursor-pointer"
              >
                {isMr ? 'रद्द' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 bg-[#0F766E] text-white rounded-xl font-bold text-sm flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle className="w-4 h-4" /> {isMr ? 'पडताळणी सेव्ह' : 'Save Check'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Price History Modal (14.4) */}
      {priceHistoryItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 text-base border border-[#D4DEE6] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2.5">
              <h4 className="font-extrabold text-lg text-[#263746]">
                {priceHistoryItem.name} — Price History
              </h4>
              <button type="button" onClick={() => setPriceHistoryItem(null)} className="min-h-[38px] px-2 cursor-pointer text-[#4B5563]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(priceHistoryItem.priceHistory && priceHistoryItem.priceHistory.length > 0
                ? priceHistoryItem.priceHistory
                : [
                    {
                      date: priceHistoryItem.purchaseDate || priceHistoryItem.updatedAt.slice(0, 10),
                      supplier: priceHistoryItem.supplier,
                      billNumber: priceHistoryItem.billNumber,
                      quantity: priceHistoryItem.quantity,
                      packPrice: priceHistoryItem.purchasePrice,
                    },
                  ]
              ).map((ph, idx) => (
                <div key={idx} className="p-3 bg-[#F3F6F8] rounded-xl border border-[#D4DEE6] flex justify-between items-center">
                  <div>
                    <div className="font-bold text-[#263746]">
                      {ph.supplier} {ph.billNumber ? `(${ph.billNumber})` : ''}
                    </div>
                    <div className="text-sm text-[#4B5563] font-mono">
                      {ph.date} • Qty: {ph.quantity}
                    </div>
                  </div>
                  <div className="font-mono font-black text-[#17324D] text-base">₹{ph.packPrice}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Discard Damaged / Expired Modal */}
      {discardItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3">
          <form onSubmit={handleSaveDiscard} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 text-base border border-[#FCD34D] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E9EEF2] pb-2.5">
              <h4 className="font-extrabold text-lg text-[#92400E]">
                {isMr ? 'खराब / कालबाह्य वजावट (Discard)' : 'Discard Damaged / Expired'}
              </h4>
              <button type="button" onClick={() => setDiscardItem(null)} className="min-h-[38px] px-2 cursor-pointer text-[#4B5563]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="font-bold text-[#263746]">{discardItem.name}</p>
            <div>
              <label className="font-bold text-[#263746] text-[15px] block mb-1">
                {isMr ? 'वजा संख्या (Qty):*' : 'Qty to Discard:*'}
              </label>
              <input
                type="number"
                min={1}
                max={discardItem.quantity}
                required
                value={discardQty}
                onChange={(e) => setDiscardQty(Number(e.target.value) || 1)}
                className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl font-mono font-bold text-base text-[#263746]"
              />
            </div>
            <div>
              <label className="font-bold text-[#263746] text-[15px] block mb-1">
                {isMr ? 'कारण (Reason):*' : 'Reason:*'}
              </label>
              <input
                type="text"
                required
                value={discardReason}
                onChange={(e) => setDiscardReason(e.target.value)}
                placeholder="Damaged seal / Expired / Spilled..."
                className="w-full min-h-[44px] px-3 py-2 border border-[#CBD5E1] rounded-xl text-base text-[#263746]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDiscardItem(null)}
                className="min-h-[44px] px-4 py-2 bg-[#F3F6F8] border border-[#CBD5E1] text-[#263746] rounded-xl font-bold text-sm cursor-pointer"
              >
                {isMr ? 'रद्द' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2 bg-[#92400E] text-white rounded-xl font-bold text-sm cursor-pointer"
              >
                {isMr ? 'नोंद जतन करा' : 'Record Discard'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
