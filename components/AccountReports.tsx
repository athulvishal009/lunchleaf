'use client';

import React, { useMemo, useState } from 'react';
import {
  calculateKeralaGst,
  formatINR,
  formatPaymentMethod,
  getLocalDateIso,
  type Booking,
  type Listing,
  type Profile,
} from '@/lib/supabase';

interface AccountReportsProps {
  mode: 'admin' | 'host';
  bookings: Booking[];
  listings: Listing[];
  hosts?: Profile[];
  hostId?: string;
}

type DateFilterMode = 'single' | 'range' | 'all';

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getBookingDateKey(b: Booking): string {
  if (b.booking_date && /^\d{4}-\d{2}-\d{2}/.test(b.booking_date)) {
    return b.booking_date.slice(0, 10);
  }
  if (b.created_at) {
    return getLocalDateIso(new Date(b.created_at));
  }
  return '';
}

function getStockStatus(qty: number): { label: string; badgeClass: string } {
  if (qty <= 0) return { label: 'Sold Out', badgeClass: 'll-badge ll-badge-red' };
  if (qty <= 3) return { label: 'Low Stock', badgeClass: 'll-badge ll-badge-amber' };
  return { label: 'In Stock', badgeClass: 'll-badge ll-badge-green' };
}

export function AccountReports({
  mode,
  bookings,
  listings,
  hosts = [],
  hostId,
}: AccountReportsProps) {
  const today = getLocalDateIso();
  const [dateMode, setDateMode] = useState<DateFilterMode>('single');
  const [selectedDate, setSelectedDate] = useState(today);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [selectedHostId, setSelectedHostId] = useState<string>('all');

  const effectiveHostFilter = mode === 'host' ? hostId || 'none' : selectedHostId;

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      if (effectiveHostFilter !== 'all' && b.host_id !== effectiveHostFilter) {
        return false;
      }
      const d = getBookingDateKey(b);
      if (dateMode === 'single') {
        return d === selectedDate;
      }
      if (dateMode === 'range') {
        if (startDate && d < startDate) return false;
        if (endDate && d > endDate) return false;
        return true;
      }
      return true;
    });
  }, [bookings, dateMode, selectedDate, startDate, endDate, effectiveHostFilter]);

  const activeBookings = useMemo(
    () => filteredBookings.filter((b) => b.booking_status !== 'cancelled'),
    [filteredBookings]
  );

  const summary = useMemo(() => {
    let totalSales = 0;
    let cashTotal = 0;
    let cashPaid = 0;
    let cashPending = 0;
    let upiTotal = 0;
    let cardTotal = 0;
    let netbankingTotal = 0;

    for (const b of activeBookings) {
      const amt = Number(b.total_amount) || 0;
      totalSales += amt;

      if (b.payment_method === 'cash') {
        cashTotal += amt;
        if (b.payment_status === 'paid') {
          cashPaid += amt;
        } else {
          cashPending += amt;
        }
      } else if (b.payment_method === 'upi') {
        upiTotal += amt;
      } else if (b.payment_method === 'card') {
        cardTotal += amt;
      } else if (b.payment_method === 'netbanking') {
        netbankingTotal += amt;
      }
    }

    return {
      totalOrders: activeBookings.length,
      cancelledOrders: filteredBookings.length - activeBookings.length,
      totalSales,
      cashTotal,
      cashPaid,
      cashPending,
      upiTotal,
      cardTotal,
      netbankingTotal,
    };
  }, [activeBookings, filteredBookings.length]);

  const stockRows = useMemo(() => {
    const soldByListing = new Map<string, number>();
    for (const b of activeBookings) {
      soldByListing.set(
        b.listing_id,
        (soldByListing.get(b.listing_id) || 0) + (Number(b.quantity) || 0)
      );
    }

    return listings
      .filter((l) => effectiveHostFilter === 'all' || l.host_id === effectiveHostFilter)
      .map((l) => {
        const available = Math.max(0, Number(l.available_slots) || 0);
        const sold = soldByListing.get(l.id) || 0;
        return {
          id: l.id,
          title: l.title,
          hostName: l.host_name || 'Host',
          price: Number(l.price_inr) || 0,
          available,
          sold,
          status: getStockStatus(available),
        };
      });
  }, [listings, activeBookings, effectiveHostFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Order ID',
      'Date',
      'Slot Time',
      'Guest Name',
      'Host Name',
      'Item',
      'Quantity',
      'Subtotal (INR)',
      'CGST 2.5% (INR)',
      'SGST 2.5% (INR)',
      'Total (INR)',
      'Payment Method',
      'Payment Status',
      'Order Status',
    ];

    const rows = filteredBookings.map((b) => {
      const gst = calculateKeralaGst(b.subtotal_amount);
      return [
        `LL-INV-${b.id.slice(0, 8).toUpperCase()}`,
        getBookingDateKey(b),
        b.slot_time,
        b.guest_name || 'Guest',
        b.host_name || 'Host',
        b.listing_title || 'Meal',
        b.quantity,
        Number(b.subtotal_amount).toFixed(2),
        gst.cgst.toFixed(2),
        gst.sgst.toFixed(2),
        Number(b.total_amount).toFixed(2),
        formatPaymentMethod(b.payment_method),
        b.payment_status,
        b.booking_status,
      ]
        .map(csvEscape)
        .join(',');
    });

    const summaryFooter = [
      '',
      [
        'SUMMARY',
        dateMode === 'single'
          ? selectedDate
          : dateMode === 'range'
          ? `${startDate} to ${endDate}`
          : 'All Dates',
        '',
        '',
        '',
        `Orders: ${summary.totalOrders}`,
        '',
        '',
        '',
        '',
        summary.totalSales.toFixed(2),
        `Cash: ${summary.cashTotal.toFixed(2)} | UPI: ${summary.upiTotal.toFixed(2)} | Card: ${summary.cardTotal.toFixed(2)}`,
        '',
        '',
      ]
        .map(csvEscape)
        .join(','),
    ];

    const csv = [headers.map(csvEscape).join(','), ...rows, ...summaryFooter].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix =
      dateMode === 'single'
        ? selectedDate
        : dateMode === 'range'
        ? `${startDate}_to_${endDate}`
        : 'all';
    link.href = url;
    link.download = `lunchleaf-account-report-${mode}-${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const rangeLabel =
    dateMode === 'single'
      ? selectedDate === today
        ? `Today (${selectedDate})`
        : selectedDate
      : dateMode === 'range'
      ? `${startDate || 'Start'} to ${endDate || 'End'}`
      : 'All Dates';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Filters Toolbar */}
      <div className="ll-surface">
        <div className="ll-surface-header" style={{ flexWrap: 'wrap' }}>
          <div>
            <h3 className="ll-surface-title">Account Reports — {rangeLabel}</h3>
            <p className="ll-surface-meta">
              {mode === 'admin'
                ? 'Platform-wide daily sales, payment-method ledger, and stock snapshot.'
                : 'Your kitchen daily sales, payment breakdown, and item stock levels.'}
            </p>
          </div>
          <button
            type="button"
            className="ll-btn ll-btn-amber ll-btn-sm"
            onClick={handleExportCsv}
            disabled={filteredBookings.length === 0}
          >
            ⬇ Export CSV
          </button>
        </div>

        <div className="ll-report-filters">
          <div className="ll-field">
            <label htmlFor={`rpt-mode-${mode}`}>Filter Period</label>
            <select
              id={`rpt-mode-${mode}`}
              className="ll-select"
              value={dateMode}
              onChange={(e) => setDateMode(e.target.value as DateFilterMode)}
            >
              <option value="single">Single Date (Daily)</option>
              <option value="range">Date Range</option>
              <option value="all">All Dates</option>
            </select>
          </div>

          {dateMode === 'single' && (
            <div className="ll-field">
              <label htmlFor={`rpt-date-${mode}`}>Date</label>
              <input
                id={`rpt-date-${mode}`}
                type="date"
                className="ll-input"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
              />
            </div>
          )}

          {dateMode === 'range' && (
            <>
              <div className="ll-field">
                <label htmlFor={`rpt-start-${mode}`}>From Date</label>
                <input
                  id={`rpt-start-${mode}`}
                  type="date"
                  className="ll-input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="ll-field">
                <label htmlFor={`rpt-end-${mode}`}>To Date</label>
                <input
                  id={`rpt-end-${mode}`}
                  type="date"
                  className="ll-input"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          )}

          {mode === 'admin' && (
            <div className="ll-field">
              <label htmlFor="rpt-host">Filter by Host</label>
              <select
                id="rpt-host"
                className="ll-select"
                value={selectedHostId}
                onChange={(e) => setSelectedHostId(e.target.value)}
              >
                <option value="all">All Hosts ({hosts.length})</option>
                {hosts.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.full_name || h.email}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Sales & Payment Ledger Summary Cards */}
      <div className="ll-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="ll-kpi-card">
          <div className="ll-kpi-label">Total Sales</div>
          <div className="ll-kpi-value" style={{ color: '#D97706' }}>
            {formatINR(summary.totalSales)}
          </div>
          <div className="ll-kpi-sub">Incl. 5% Kerala GST (excl. cancelled)</div>
        </div>
        <div className="ll-kpi-card">
          <div className="ll-kpi-label">Total Orders</div>
          <div className="ll-kpi-value">{summary.totalOrders}</div>
          <div className="ll-kpi-sub">
            {summary.cancelledOrders > 0
              ? `${summary.cancelledOrders} cancelled excluded`
              : 'Active & completed orders'}
          </div>
        </div>
        <div className="ll-kpi-card">
          <div className="ll-kpi-label">Cash Total</div>
          <div className="ll-kpi-value">{formatINR(summary.cashTotal)}</div>
          <div className="ll-kpi-sub">
            Paid: {formatINR(summary.cashPaid)} • Pending: {formatINR(summary.cashPending)}
          </div>
        </div>
        <div className="ll-kpi-card">
          <div className="ll-kpi-label">UPI / GPay Total</div>
          <div className="ll-kpi-value">{formatINR(summary.upiTotal)}</div>
          <div className="ll-kpi-sub">Digital UPI payments</div>
        </div>
        <div className="ll-kpi-card">
          <div className="ll-kpi-label">Card Total</div>
          <div className="ll-kpi-value">{formatINR(summary.cardTotal)}</div>
          <div className="ll-kpi-sub">
            {summary.netbankingTotal > 0
              ? `Net Banking: ${formatINR(summary.netbankingTotal)}`
              : 'Debit / Credit cards'}
          </div>
        </div>
      </div>

      {/* Item Stock Details Table */}
      <div className="ll-surface" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px 10px' }}>
          <h3 className="ll-surface-title">Item Stock Details</h3>
          <p className="ll-surface-meta">
            Current live quantity vs units sold during {rangeLabel}. Low stock threshold: ≤ 3.
          </p>
        </div>

        {stockRows.length === 0 ? (
          <div style={{ padding: '0 20px 20px' }}>
            <div className="ll-empty">No menu items found for the selected filter.</div>
          </div>
        ) : (
          <div className="ll-table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
            <table className="ll-table">
              <thead>
                <tr>
                  <th>Item Name</th>
                  {mode === 'admin' && <th>Host</th>}
                  <th>Unit Price</th>
                  <th>Current Available Qty</th>
                  <th>Sold Qty ({rangeLabel})</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {stockRows.map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.title}</strong></td>
                    {mode === 'admin' && <td>{row.hostName}</td>}
                    <td>{formatINR(row.price)}</td>
                    <td><strong>{row.available}</strong></td>
                    <td>{row.sold}</td>
                    <td>
                      <span className={row.status.badgeClass}>{row.status.label}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Filtered Sales Ledger Table */}
      <div className="ll-surface" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '18px 20px 10px' }}>
          <h3 className="ll-surface-title">Sales Ledger ({filteredBookings.length})</h3>
          <p className="ll-surface-meta">Detailed order breakdown by payment method for {rangeLabel}.</p>
        </div>

        {filteredBookings.length === 0 ? (
          <div style={{ padding: '0 20px 20px' }}>
            <div className="ll-empty">No orders recorded for {rangeLabel}.</div>
          </div>
        ) : (
          <div className="ll-table-wrap" style={{ border: 'none', borderRadius: 0, boxShadow: 'none' }}>
            <table className="ll-table">
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th>Date / Slot</th>
                  <th>Guest</th>
                  {mode === 'admin' && <th>Host</th>}
                  <th>Item × Qty</th>
                  <th>Payment Method</th>
                  <th>Payment Status</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {filteredBookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <code style={{ fontSize: 12 }}>#{b.id.slice(0, 8).toUpperCase()}</code>
                    </td>
                    <td>
                      <div>{getBookingDateKey(b)}</div>
                      <small style={{ color: '#64746E' }}>{b.slot_time}</small>
                    </td>
                    <td>{b.guest_name || 'Guest'}</td>
                    {mode === 'admin' && <td>{b.host_name || 'Host'}</td>}
                    <td>
                      {b.listing_title || 'Meal'} × {b.quantity}
                    </td>
                    <td>
                      <span className="ll-badge ll-badge-slate">
                        {formatPaymentMethod(b.payment_method)}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`ll-badge ${
                          b.payment_status === 'paid'
                            ? 'll-badge-green'
                            : b.payment_status === 'refunded'
                            ? 'll-badge-red'
                            : 'll-badge-amber'
                        }`}
                      >
                        {b.payment_status.replace('_', ' ')}
                      </span>
                    </td>
                    <td><strong>{formatINR(b.total_amount)}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
