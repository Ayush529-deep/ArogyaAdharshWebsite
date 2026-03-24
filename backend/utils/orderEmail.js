const nodemailer = require('nodemailer');

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;

  const emailUser = process.env.EMAIL_USER;
  const emailPass = process.env.EMAIL_PASS;

  if (!emailUser || !emailPass) {
    return null;
  }

  transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: emailUser,
      pass: emailPass,
    },
  });

  return transporter;
};

const formatMoney = (currencyCode, amount) => {
  const numericAmount = Number(amount || 0);
  return `${currencyCode || ''} ${numericAmount.toFixed(2)}`.trim();
};

const getAdminMailbox = () =>
  String(process.env.ADMIN_EMAIL || process.env.EMAIL_USER || '').trim();

const formatAddressLine = (address = {}) => {
  if (!address) return 'Address not available';

  const name = [address.first_name, address.last_name].filter(Boolean).join(' ').trim();
  const line = [
    name,
    address.company_name,
    address.address_line1,
    address.address_line2,
    [address.city, address.state, address.postal_code].filter(Boolean).join(' ').trim(),
    address.country_name || address.country,
    address.phone,
    address.email,
  ]
    .filter(Boolean)
    .join(', ');

  return line || 'Address not available';
};

const sendOrderEmail = async ({ customer, order, items, address, mailType }) => {
  const mailer = getTransporter();

  if (!mailer) {
    return { skipped: true, reason: 'Missing SMTP config or customer email' };
  }

  const isPaidMail = mailType === 'paid';
  const isDeliveredMail = mailType === 'delivered';
  const heading = isDeliveredMail
    ? 'Order Delivered'
    : (isPaidMail ? 'Payment Received' : 'Order Confirmation');
  const subject = isDeliveredMail
    ? `Order Delivered #${order.order_id}`
    : (isPaidMail ? `Payment Received #${order.order_id}` : `New Order Placed #${order.order_id}`);
  const introLine = isDeliveredMail
    ? 'Your order has been delivered successfully.'
    : (isPaidMail
      ? 'We have successfully received your payment.'
      : 'Your order has been placed successfully.');
  const amountLabel = isPaidMail ? 'Paid Amount' : (isDeliveredMail ? 'Delivered Order Amount' : 'Order Amount');
  const addressLine = formatAddressLine(address);

  const itemRowsHtml = items
    .map((item) => {
      const variantText = item.variant_label ? ` (${item.variant_label})` : '';
      return `<tr>
        <td style="padding:8px;border:1px solid #e5e7eb;">${item.product_name || 'Product'}${variantText}</td>
        <td style="padding:8px;border:1px solid #e5e7eb;text-align:center;">${item.quantity}</td>
        <td style="padding:8px;border:1px solid #e5e7eb;text-align:right;">${formatMoney(order.currency_code, item.price)}</td>
      </tr>`;
    })
    .join('');

  const itemRowsText = items
    .map((item, index) => {
      const variantText = item.variant_label ? ` (${item.variant_label})` : '';
      return `${index + 1}. ${item.product_name || 'Product'}${variantText} | Qty: ${item.quantity} | Price: ${formatMoney(order.currency_code, item.price)}`;
    })
    .join('\n');

  const text = `Hi ${customer.name || 'Customer'},\n\nYour order has been placed successfully.\n\nOrder ID: ${order.order_id}\nOrder Date: ${new Date(order.created_at).toLocaleString()}\nStatus: ${order.status}\n\nItems:\n${itemRowsText}\n\nSubtotal: ${formatMoney(order.currency_code, order.total_amount)}\nShipping: ${formatMoney(order.currency_code, order.shipping_cost)}\nDuties/Tax: ${formatMoney(order.currency_code, order.duties_tax)}\nTotal: ${formatMoney(order.currency_code, order.total_amount)}\n\nThank you for shopping with us.`;
  const textMail = `Hi ${customer.name || 'Customer'},\n\n${introLine}\n\nOrder ID: ${order.order_id}\nOrder Date: ${new Date(order.created_at).toLocaleString()}\nStatus: ${order.status}\n${amountLabel}: ${formatMoney(order.currency_code, order.total_amount)}\nDelivery Address: ${addressLine}\n\nItems:\n${itemRowsText}\n\nSubtotal: ${formatMoney(order.currency_code, order.total_amount)}\nShipping: ${formatMoney(order.currency_code, order.shipping_cost)}\nDuties/Tax: ${formatMoney(order.currency_code, order.duties_tax)}\nTotal: ${formatMoney(order.currency_code, order.total_amount)}\n\nThank you for shopping with us.`;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;">
      <h2 style="margin-bottom:8px;">${heading}</h2>
      <p>Hi ${customer.name || 'Customer'},</p>
      <p>${introLine}</p>
      <p><strong>Order ID:</strong> #${order.order_id}<br />
         <strong>Order Date:</strong> ${new Date(order.created_at).toLocaleString()}<br />
         <strong>Status:</strong> ${order.status}<br />
         <strong>${amountLabel}:</strong> ${formatMoney(order.currency_code, order.total_amount)}<br />
         <strong>Delivery Address:</strong> ${addressLine}</p>

      <table style="width:100%;border-collapse:collapse;margin-top:16px;">
        <thead>
          <tr>
            <th style="padding:8px;border:1px solid #e5e7eb;text-align:left;background:#f9fafb;">Item</th>
            <th style="padding:8px;border:1px solid #e5e7eb;text-align:center;background:#f9fafb;">Qty</th>
            <th style="padding:8px;border:1px solid #e5e7eb;text-align:right;background:#f9fafb;">Price</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
        </tbody>
      </table>

      <p style="margin-top:16px;">
        <strong>Subtotal:</strong> ${formatMoney(order.currency_code, order.total_amount)}<br />
        <strong>Shipping:</strong> ${formatMoney(order.currency_code, order.shipping_cost)}<br />
        <strong>Duties/Tax:</strong> ${formatMoney(order.currency_code, order.duties_tax)}<br />
        <strong>Total:</strong> ${formatMoney(order.currency_code, order.total_amount)}
      </p>

      <p>Thank you for shopping with us.</p>
    </div>
  `;

  const toEmail = isPaidMail || isDeliveredMail
    ? String(customer?.email || '').trim()
    : getAdminMailbox();

  if (!toEmail) {
    return { skipped: true, reason: 'Missing recipient email for this mail type' };
  }

  const customerEmail = String(customer?.email || '').trim();
  const adminSender = String(process.env.EMAIL_USER || '').trim();
  const customerName = String(customer?.name || 'Customer').trim();
  const fromHeader = (!isPaidMail && !isDeliveredMail && customerEmail)
    ? `${customerName} via Arogya Adharsh <${adminSender}>`
    : `Arogya Adharsh Admin <${adminSender}>`;

  await mailer.sendMail({
    from: fromHeader,
    to: toEmail,
    subject,
    text: textMail,
    html,
  });

  return { sent: true };
};

const sendOrderConfirmationEmail = async ({ customer, order, items, address }) =>
  sendOrderEmail({ customer, order, items, address, mailType: 'confirmed' });

const sendPaymentReceivedEmail = async ({ customer, order, items, address }) =>
  sendOrderEmail({ customer, order, items, address, mailType: 'paid' });

const sendOrderDeliveredEmail = async ({ customer, order, items, address }) =>
  sendOrderEmail({ customer, order, items, address, mailType: 'delivered' });

module.exports = {
  sendOrderConfirmationEmail,
  sendPaymentReceivedEmail,
  sendOrderDeliveredEmail,
};
