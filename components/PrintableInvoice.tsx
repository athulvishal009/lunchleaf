'use client';

import React from 'react';
import {
  calculateKeralaGst,
  formatINR,
  formatPaymentMethod,
  type Booking,
} from '@/lib/supabase';

interface PrintableInvoiceProps {
  booking: Booking;
  onClose: () => void;
}

export function PrintableInvoice({ booking, onClose }: PrintableInvoiceProps) {
  const quantity = Math.max(1, Number(booking.quantity) || 1);
  const subtotal = Number(booking.subtotal_amount) || 0;
  const unitPrice = subtotal / quantity;
  const gst = calculateKeralaGst(subtotal);
  const invoiceNumber = `LL-INV-${booking.id.slice(0, 8).toUpperCase()}`;
  const createdAtDate = booking.created_at
    ? new Date(booking.created_at).toLocaleString('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : booking.booking_date || '—';

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="ll-modal-overlay ll-invoice-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ll-invoice-modal">
        <div className="ll-invoice-toolbar ll-no-print">
          <strong>Invoice Preview</strong>
          <div className="ll-btn-row">
            <button
              type="button"
              className="ll-btn ll-btn-amber ll-btn-sm"
              onClick={handlePrint}
            >
              🖨 Print / Save PDF
            </button>
            <button
              type="button"
              className="ll-btn ll-btn-outline-light ll-btn-sm"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        <article className="ll-invoice-sheet ll-invoice-printable">
          <header className="ll-invoice-header">
            <div className="ll-invoice-brand">
              <img
                src="/assets/lunch-leaf-logo.webp"
                alt="Lunch Leaf"
                className="ll-invoice-logo"
              />
              <div>
                <h2>Lunch Leaf</h2>
                <p>Wrapped with Love • Homemade Kerala Goodness</p>
                <small>FSSAI Reg. No. 21326188000487</small>
              </div>
            </div>
            <div className="ll-invoice-meta-right">
              <div className="ll-invoice-title-tag">TAX INVOICE</div>
              <div>
                <strong>Order ID:</strong> {invoiceNumber}
              </div>
              <div>
                <strong>Booked On:</strong> {createdAtDate}
              </div>
              <div>
                <strong>Dining Slot:</strong> {booking.booking_date || '—'} • {booking.slot_time}
              </div>
            </div>
          </header>

          <section className="ll-invoice-parties">
            <div>
              <div className="ll-invoice-label">Billed To (Guest)</div>
              <strong>{booking.guest_name || 'Guest'}</strong>
              {booking.guest_email && <div className="ll-invoice-muted">{booking.guest_email}</div>}
            </div>
            <div>
              <div className="ll-invoice-label">Prepared By (Host)</div>
              <strong>{booking.host_name || 'Lunch Leaf Host'}</strong>
              {booking.host_email && <div className="ll-invoice-muted">{booking.host_email}</div>}
              {booking.listing_area_name && (
                <div className="ll-invoice-muted">Area: {booking.listing_area_name}</div>
              )}
            </div>
            <div>
              <div className="ll-invoice-label">Payment Info</div>
              <div>
                <strong>Method:</strong> {formatPaymentMethod(booking.payment_method)}
              </div>
              <div>
                <strong>Payment Status:</strong>{' '}
                <span style={{ textTransform: 'capitalize' }}>
                  {booking.payment_status.replace('_', ' ')}
                </span>
              </div>
              <div>
                <strong>Order Status:</strong>{' '}
                <span style={{ textTransform: 'capitalize' }}>{booking.booking_status}</span>
              </div>
            </div>
          </section>

          <table className="ll-invoice-table">
            <thead>
              <tr>
                <th>Item Name</th>
                <th style={{ textAlign: 'center' }}>Qty</th>
                <th style={{ textAlign: 'right' }}>Unit Price</th>
                <th style={{ textAlign: 'right' }}>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>{booking.listing_title || 'Homemade Kerala Meal'}</strong>
                  {booking.notes && (
                    <div className="ll-invoice-muted" style={{ marginTop: 2 }}>
                      Note: {booking.notes}
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'center' }}>{quantity}</td>
                <td style={{ textAlign: 'right' }}>{formatINR(unitPrice)}</td>
                <td style={{ textAlign: 'right' }}>{formatINR(subtotal)}</td>
              </tr>
            </tbody>
          </table>

          <div className="ll-invoice-totals">
            <div className="ll-invoice-total-row">
              <span>Subtotal</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            <div className="ll-invoice-total-row">
              <span>CGST (2.5%)</span>
              <span>{formatINR(gst.cgst)}</span>
            </div>
            <div className="ll-invoice-total-row">
              <span>SGST (2.5%)</span>
              <span>{formatINR(gst.sgst)}</span>
            </div>
            <div className="ll-invoice-total-row grand">
              <span>Total Amount</span>
              <span>{formatINR(booking.total_amount)}</span>
            </div>
          </div>

          <footer className="ll-invoice-footer">
            <p>Thank you for dining with Lunch Leaf — Wrapped with Love.</p>
            <small>
              Netaji Road, Edappally, Ernakulam, Kerala 682024 • lunchleaf26@gmail.com • +91 75111 53389
            </small>
          </footer>
        </article>
      </div>
    </div>
  );
}
