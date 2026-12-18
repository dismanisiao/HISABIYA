import { useState } from "react";

export default function About() {
  return (
    <div className="content-page">
      <button className="back-btn" onClick={() => window.history.back()}>
        ← Back
      </button>
      <h1>About HISABIYA</h1>
      <p className="page-description">
        Local-first accounting and inventory management for small businesses
        in Nepal.
      </p>
      <section className="about-card">
        <h2>What it does</h2>
        <ul>
          <li>Double-entry bookkeeping with debit and credit journal entries</li>
          <li>Sales invoices and purchase bills</li>
          <li>Inventory tracking with stock movements</li>
          <li>Customer and supplier directory</li>
          <li>Financial reports: trial balance, balance sheet, income statement</li>
          <li>NFRS-oriented reporting for Nepalese businesses</li>
        </ul>
      </section>
      <section className="about-card">
        <h2>How it works</h2>
        <p>
          The app runs on your desktop. All data is stored locally in a SQLite
          database file on your computer — nothing is sent to a server unless
          you choose to share it.
        </p>
        <p>
          Built with <strong>React</strong>, <strong>Tauri</strong>, and
          <strong>Rust</strong>. Currency is Nepalese Rupee (NPR), with amounts
          stored as whole paisa to avoid rounding errors.
        </p>
      </section>
      <section className="about-card">
        <h2>Version</h2>
        <p>HISABIYA v0.1.0 — early development</p>
        <p>
          This is a work in progress. Features are added regularly — check back
          often or contribute on GitHub.
        </p>
      </section>
    </div>
  );
}
