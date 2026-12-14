import { paymentStatus } from "../payments/model";
import { money } from "../ledger/format";
import { numberOf, type Invoice } from "./model";

export default function InvoiceView({
  invoice: i,
  receive,
  close,
}: {
  invoice: Invoice;
  receive: (id: number) => void;
  close: () => void;
}) {
  // Only the customer-facing article is printed. Keep cost and margin private.
  const subtotal = BigInt(i.total) + BigInt(i.discount) - BigInt(i.vat);
  return (
    <>
      <div className="tools">
        <button onClick={close}>← All invoices</button>
        {i.due !== "0" && (
          <button className="receive" onClick={() => receive(i.id)}>
            Receive payment
          </button>
        )}
        <button className="primary" onClick={() => window.print()}>
          Print invoice
        </button>
      </div>
      <article className="invoice">
        <header>
          <div>
            <strong>{i.business}</strong>
            <p>{i.date}</p>
          </div>
          <div>
            <h2>{numberOf(i.id)}</h2>
            <span>{paymentStatus(i)}</span>
          </div>
        </header>
        <div className="buyer">
          <small>Bill to</small>
          <strong>{i.customer}</strong>
          {i.address && <span>{i.address}</span>}
          {i.tax_number && <span>PAN/VAT {i.tax_number}</span>}
        </div>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Quantity</th>
                <th>Price</th>
                <th>Amount (NPR)</th>
              </tr>
            </thead>
            <tbody>
              {i.lines.map(([name, unit, qty, price]) => (
                <tr key={name}>
                  <td>{name}</td>
                  <td>
                    {qty} {unit}
                  </td>
                  <td>{money(price)}</td>
                  <td>{money(String(BigInt(price) * BigInt(qty)))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th colSpan={3}>Subtotal</th>
                <td>{money(String(subtotal))}</td>
              </tr>
              <tr>
                <th colSpan={3}>Discount</th>
                <td>−{money(i.discount)}</td>
              </tr>
              <tr>
                <th colSpan={3}>VAT</th>
                <td>{money(i.vat)}</td>
              </tr>
              <tr>
                <th colSpan={3}>Total (NPR)</th>
                <td>{money(i.total)}</td>
              </tr>
              {i.payment === "Credit" && (
                <>
                  <tr>
                    <th colSpan={3}>Received</th>
                    <td>{money(String(BigInt(i.total) - BigInt(i.due)))}</td>
                  </tr>
                  <tr>
                    <th colSpan={3}>Balance due (NPR)</th>
                    <td>{money(i.due)}</td>
                  </tr>
                </>
              )}
            </tfoot>
          </table>
        </div>
        {i.notes && <p>{i.notes}</p>}
      </article>
      <div className="margin-summary">
        <span>Cost of goods sold · NPR {money(i.cost)}</span>
        <strong>
          {i.profit.startsWith("-") ? "Gross loss" : "Gross profit"} · NPR{" "}
          {money(i.profit)}
        </strong>
      </div>
    </>
  );
}
