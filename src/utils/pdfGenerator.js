import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { getSignatureImageSrc } from '@/utils/signatureUrl';
import { PDF_REPORT_STYLES } from '@/utils/pdfReportStyles';
import {
  getPdfLogoUrl,
  getPdfSignatureOrigin,
  signatureSrcForInstallationPdf,
} from '@/utils/pdfCloudinaryAssets';
import {
  parseChecklistCsv,
  SERVICE_SPARES_ITEMS,
  SERVICE_SPARES_SECTION_LABEL,
} from '@/lib/serviceChecklistItems';

// Helper function to format dates
const formatDate = (dateString) => {
  if (!dateString) return '';
  const dateObj = new Date(dateString);
  if (isNaN(dateObj)) return dateString;
  const day = String(dateObj.getDate()).padStart(2, '0');
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const year = dateObj.getFullYear();
  return `${day}-${month}-${year}`;
};

// Generate HTML template for the service report
const generateHTMLTemplate = (reportData, productData, assetOptions = {}) => {
  const logoUrl = assetOptions.logoUrl || '/images/logo.png';
  const checklistArray = parseChecklistCsv(reportData.checklist);

  // Parse spare parts data
  let sparePartsData = [];
  if (reportData.replaced_parts && Array.isArray(reportData.replaced_parts)) {
    sparePartsData = reportData.replaced_parts.map((part, index) => ({
      serial: index + 1,
      replaced: part.replaced || '',
      toBeReplaced: part.to_be_replaced || ''
    }));
  } else if (reportData.replaced && reportData.to_be_replaced) {
    const replacedItems = reportData.replaced.split(',').map(item => item.trim()).filter(item => item);
    const toBeReplacedItems = reportData.to_be_replaced.split(',').map(item => item.trim()).filter(item => item);
    const maxItems = Math.max(replacedItems.length, toBeReplacedItems.length);
    sparePartsData = Array.from({ length: maxItems }, (_, index) => ({
      serial: index + 1,
      replaced: replacedItems[index] || '',
      toBeReplaced: toBeReplacedItems[index] || ''
    }));
  } else {
    sparePartsData = [{ serial: 1, replaced: '', toBeReplaced: '' }];
  }

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Service Report</title>
        <style>${PDF_REPORT_STYLES}</style>
    </head>
    <body>
        <div class="container">
            <div class="company-info">
                <div class="logo">
                    <img src="${logoUrl}" alt="Dynaclean Industries" class="logo" crossorigin="anonymous">
                </div>
                <div class="company-details">
                    <h1>DYNACLEAN INDUSTRIES PRIVATE LIMITED</h1>
                    <p>1st Floor, 13-B, Kattabomman Street, Gandhi Nagar Main Road,</p> 
                    <p>Gandhi Nagar, Ganapathy, Coimbatore, Tamil Nadu, Pin: 641006.</p>
                    <div class="contact-info">
                        <span class="icon">&#9993;</span>
                        <p>service@dynacleanindustries.com, sales@dynacleanindustries.com</p>
                    </div>
                    <div class="contact-info">
                        <span class="icon">&#9990;</span>
                        <p>011-45143666, +91-9205551085, +91-7982456944</p>
                    </div>
                </div>
            </div>

            <h2>SERVICE REPORT</h2>

            <table>
                <tr>
                    <td><strong>Service Date:</strong></td>
                    <td>${formatDate(reportData.complaint_date)}</td>
                    <td><strong>Report ID:</strong></td>
                    <td>${reportData.service_id || ''}</td>
                </tr>
                <tr>
                    <td><strong>Customer Name:</strong></td>
                    <td colspan="3">${productData.customer_name || ''}</td>
                </tr>
                <tr>
                    <td><strong>Address:</strong></td>
                    <td colspan="3">${productData.customer_address || ''}</td>
                </tr>
                <tr>
                    <td><strong>Installation Address:</strong></td>
                    <td colspan="3">${productData.installed_address || ''}</td>
                </tr>
                <tr>
                    <td><strong>Invoice Date:</strong></td>
                    <td>${formatDate(productData.invoice_date)}</td>
                    <td><strong>Invoice No:</strong></td>
                    <td>${productData.invoice_number || ''}</td>
                </tr>
                <tr>
                    <td><strong>Serial:</strong></td>
                    <td>${reportData.serial_number || ''}</td>
                    <td><strong>Contact Person:</strong></td>
                    <td>${productData.contact_person || productData.site_person || ''}</td>
                </tr>
                <tr>
                    <td><strong>Product Name:</strong></td>
                    <td>${productData.product_name || ''}</td>
                    <td><strong>Contact Number:</strong></td>
                    <td>${productData.contact || ''}</td>
                </tr>
                <tr>
                    <td><strong>Model:</strong></td>
                    <td>${productData.model || ''}</td>
                    <td><strong>Email:</strong></td>
                    <td>${productData.email || ''}</td>
                </tr>
            </table>

            <div class="service-group">
                <h3><strong>${SERVICE_SPARES_SECTION_LABEL}</strong></h3>
                <div class="checkbox-group">
                    ${SERVICE_SPARES_ITEMS.map(item => `
                        <div class="checkbox-item">
                            <input type="checkbox" ${checklistArray.includes(item) ? 'checked' : ''} disabled>
                            <span>${item}</span>
                        </div>
                    `).join('')}
                </div>
            </div>

            <div class="service-group">
                <h3><strong>SERVICE RENDERED</strong></h3>
                <div class="form-group">
                    <label>Nature of Complaint:</label>
                    <span>${reportData.nature_of_complaints || ''}</span>
                </div>
                <div class="form-group">
                    <label>Observation:</label>
                    <span>${reportData.observation || ''}</span>
                </div>
                <div class="form-group">
                    <label>Action Taken:</label>
                    <span>${reportData.action_taken || ''}</span>
                </div>
            </div>

            <div class="service-group">
                <h3><strong>SPARE PARTS DETAILS</g strong></h3>
                <table>
                    <tr>
                        <th>S. No.</th>
                        <th>REPLACED</th>
                        <th>TO BE REPLACED</th>
                    </tr>
                    ${sparePartsData.map(part => `
                        <tr>
                            <td>${part.serial}</td>
                            <td>${part.replaced}</td>
                            <td>${part.toBeReplaced}</td>
                        </tr>
                    `).join('')}
                </table>

                <div class="rating-section">
                    <div class="form-group">
                        <label><strong>Please Rate the service:</strong></label>
                    </div>
                    <div class="rating-options">
                        <div class="rating-option">
                            <input type="radio" ${reportData.service_rate === 'extremelySatisfied' ? 'checked' : ''} disabled>
                            <span>Extremely satisfied</span>
                        </div>
                        <div class="rating-option">
                            <input type="radio" ${reportData.service_rate === 'satisfied' ? 'checked' : ''} disabled>
                            <span>Satisfied</span>
                        </div>
                        <div class="rating-option">
                            <input type="radio" ${reportData.service_rate === 'dissatisfied' ? 'checked' : ''} disabled>
                            <span>Dissatisfied</span>
                        </div>
                        <div class="rating-option">
                            <input type="radio" ${reportData.service_rate === 'annoyed' ? 'checked' : ''} disabled>
                            <span>Annoyed</span>
                        </div>
                    </div>
                </div>

                <div class="form-group">
                    <label><strong>Customer Feedback:</strong></label>
                    <span>${reportData.feedback || ''}</span>
                </div>

                <div class="signature-section">
                    <div class="signature-group">
                        <div><strong>Authorized Person Signature:</strong></div>
                        <div class="signature-box">
                            ${reportData.authorised_person_sign_data ? 
      `<img src="${reportData.authorised_person_sign_data}" alt="Engineer Signature" style="max-width: 100%; max-height: 100%;">` :
      (reportData.authorised_person_sign ? 
        `<img src="${getSignatureImageSrc(reportData.authorised_person_sign)}" alt="Engineer Signature" style="max-width: 100%; max-height: 100%;">` :
        'Signature')
    }
                        </div>
                        <div class="signature-details">
                            <div><strong>Name:</strong> ${reportData.authorised_person_name || ''}</div>
                            <div><strong>Designation:</strong> ${reportData.authorised_person_designation || ''}</div>
                            <div><strong>Contact Number:</strong> ${reportData.authorised_person_mobile || ''}</div>
                        </div>
                    </div>

                    <div class="signature-group">
                        <div><strong>Customer Signature:</strong></div>
                        <div class="signature-box">
                            ${reportData.customer_sign_data ? 
      `<img src="${reportData.customer_sign_data}" alt="Customer Signature" style="max-width: 100%; max-height: 100%;">` :
      (reportData.customer_sign ? 
        `<img src="${getSignatureImageSrc(reportData.customer_sign)}" alt="Customer Signature" style="max-width: 100%; max-height: 100%;">` :
        'Signature')
    }
                        </div>
                        <div class="signature-details">
                            <div><strong>Name:</strong> ${reportData.customer_name || ''}</div>
                            <div><strong>Designation:</strong> ${reportData.customer_designation || ''}</div>
                            <div><strong>Contact Number:</strong> ${reportData.customer_mobile || ''}</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </body>
    </html>
  `;
};

const generateInstallationHTMLTemplate = (
  reportData,
  productData,
  installData,
  trainees = [],
  assetOptions = {}
) => {
  const logoUrl = assetOptions.logoUrl || '/images/logo.png';
  const origin = assetOptions.origin || '';
  const instDate = formatDate(
    installData?.installation_date ||
      productData?.installation_date ||
      reportData?.completed_date
  );
  const contactPerson =
    productData?.contact_person || productData?.site_person || "";
  const rate = reportData.service_rate || installData?.service_rating || "";
  const checklistArray = parseChecklistCsv(reportData.checklist);

  const traineeRows =
    trainees && trainees.length > 0
      ? trainees
          .map(
            (t, i) => `
                        <tr>
                            <td>${i + 1}</td>
                            <td>${t.name || ""}</td>
                            <td>${t.designation || ""}</td>
                            <td>${t.contact || ""}</td>
                        </tr>`
          )
          .join("")
      : [1, 2, 3]
          .map(
            (i) => `
                        <tr>
                            <td>${i}</td>
                            <td></td>
                            <td></td>
                            <td></td>
                        </tr>`
          )
          .join("");

  const statusNorm = String(reportData.status || "").trim().toUpperCase();
  const completeChecked = statusNorm === "COMPLETED";
  const incompleteChecked =
    statusNorm !== "" && statusNorm !== "COMPLETED";

  const engineerSrc = signatureSrcForInstallationPdf(
    reportData,
    'engineer',
    origin
  );
  const customerSrc = signatureSrcForInstallationPdf(
    reportData,
    'customer',
    origin
  );
  const engineerImg = engineerSrc
    ? `<img src="${engineerSrc}" alt="Engineer Signature" crossorigin="anonymous" style="max-width: 100%; max-height: 100%;">`
    : 'Signature';
  const customerImg = customerSrc
    ? `<img src="${customerSrc}" alt="Customer Signature" crossorigin="anonymous" style="max-width: 100%; max-height: 100%;">`
    : 'Signature';

  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Installation Report</title>
        <style>${PDF_REPORT_STYLES}</style>
    </head>
    <body>
        <div class="container installation-single-page">
            <div class="company-info">
                <div class="logo">
                    <img src="${logoUrl}" alt="Dynaclean Industries" class="logo" crossorigin="anonymous">
                </div>
                <div class="company-details">
                    <h1>DYNACLEAN INDUSTRIES</h1>
                    <p>1st Floor, 13-B, Kattabomman Street, Gandhi Nagar Main Road,</p>
                    <p>Gandhi Nagar, Ganapathy, Coimbatore, Tamil Nadu, Pin: 641006.</p>
                    <div class="contact-info">
                        <span class="icon">&#9993;</span>
                        <p>service@dynacleanindustries.com, sales@dynacleanindustries.com</p>
                    </div>
                    <div class="contact-info">
                        <span class="icon">&#9990;</span>
                        <p>011-45143666, +91-9205551085, +91-7982456944</p>
                    </div>
                </div>
            </div>

            <h2 class="installation-report-title">INSTALLATION REPORT</h2>

            <table>
                <tr>
                    <td><strong>Installation Date:</strong></td>
                    <td>${instDate}</td>
                    <td><strong>Report ID:</strong></td>
                    <td>${reportData.service_id || ""}</td>
                </tr>
                <tr>
                    <td><strong>Customer Name:</strong></td>
                    <td colspan="3">${productData.customer_name || ""}</td>
                </tr>
                <tr>
                    <td><strong>Address:</strong></td>
                    <td colspan="3">${productData.customer_address || ""}</td>
                </tr>
                <tr>
                    <td><strong>Installation Address:</strong></td>
                    <td colspan="3">${productData.installed_address || ""}</td>
                </tr>
                <tr>
                    <td><strong>Invoice Date:</strong></td>
                    <td>${formatDate(productData.invoice_date)}</td>
                    <td><strong>Invoice No:</strong></td>
                    <td>${productData.invoice_number || ""}</td>
                </tr>
                <tr>
                    <td><strong>Serial:</strong></td>
                    <td>${reportData.serial_number || ""}</td>
                    <td><strong>Contact Person:</strong></td>
                    <td>${contactPerson}</td>
                </tr>
                <tr>
                    <td><strong>Product Name:</strong></td>
                    <td>${productData.product_name || ""}</td>
                    <td><strong>Contact Number:</strong></td>
                    <td>${productData.contact || ""}</td>
                </tr>
                <tr>
                    <td><strong>Model:</strong></td>
                    <td>${productData.model || ""}</td>
                    <td><strong>Email:</strong></td>
                    <td>${productData.email || ""}</td>
                </tr>
            </table>

            <div class="service-group">
                <h3><strong>${SERVICE_SPARES_SECTION_LABEL}</strong></h3>
                <div class="checkbox-group">
                    ${SERVICE_SPARES_ITEMS.map(item => `
                        <div class="checkbox-item">
                            <input type="checkbox" ${checklistArray.includes(item) ? 'checked' : ''} disabled>
                            <span>${item}</span>
                        </div>
                    `).join('')}
                </div>
            </div>

            <div class="service-group">
                <h3><strong>SERVICE RENDERED</strong></h3>
                <div class="form-group">
                    <label>Nature of Complaint:</label>
                    <span>${reportData.nature_of_complaints || ""}</span>
                </div>
                <div class="form-group">
                    <label>Observation:</label>
                    <span>${reportData.observation || ""}</span>
                </div>
                <div class="form-group">
                    <label>Action Taken:</label>
                    <span>${reportData.action_taken || ""}</span>
                </div>
            </div>

            <div class="service-group">
                <h3><strong>SERVICE RENDERED: INSTALLATION AND DEMONSTRATION</strong></h3>
                <div class="install-status-row">
                    <strong>Status of Installation:</strong>
                    <label><input type="radio" ${completeChecked ? "checked" : ""} disabled> Complete</label>
                    <label><input type="radio" ${incompleteChecked ? "checked" : ""} disabled> Incomplete</label>
                </div>
                <div class="form-group">
                    <label>Defects found on inspection (if any):</label>
                    <span>${installData?.defects_on_inspection || ""}</span>
                </div>
                <div class="form-group">
                    <label>Engineer's Remarks:</label>
                    <span>${installData?.engineer_remarks || ""}</span>
                </div>
            </div>

            <div class="service-group">
                <h3><strong>CUSTOMER TRAINING AND DEMONSTRATION RECORD</strong></h3>
                <table>
                    <tr>
                        <th>S. No.</th>
                        <th>NAME OF TRAINEES</th>
                        <th>DESIGNATION</th>
                        <th>CONTACT NO.</th>
                    </tr>
                    ${traineeRows}
                </table>

                <div class="rating-section">
                    <div class="form-group">
                        <label><strong>Please Rate the service:</strong></label>
                    </div>
                    <div class="rating-options">
                        <div class="rating-option">
                            <input type="radio" ${rate === "extremelySatisfied" ? "checked" : ""} disabled>
                            <span>Extremely satisfied</span>
                        </div>
                        <div class="rating-option">
                            <input type="radio" ${rate === "satisfied" ? "checked" : ""} disabled>
                            <span>Satisfied</span>
                        </div>
                        <div class="rating-option">
                            <input type="radio" ${rate === "dissatisfied" ? "checked" : ""} disabled>
                            <span>Dissatisfied</span>
                        </div>
                        <div class="rating-option">
                            <input type="radio" ${rate === "annoyed" ? "checked" : ""} disabled>
                            <span>Annoyed</span>
                        </div>
                    </div>
                </div>

                <div class="form-group">
                    <label><strong>Customer Feedback:</strong></label>
                    <span>${reportData.feedback || installData?.customer_feedback || ""}</span>
                </div>

                <div class="signature-section">
                    <div class="signature-group">
                        <div><strong>Authorized Person Signature:</strong></div>
                        <div class="signature-box">${engineerImg}</div>
                        <div class="signature-details">
                            <div><strong>Name:</strong> ${reportData.authorised_person_name || ""}</div>
                            <div><strong>Designation:</strong> ${reportData.authorised_person_designation || ""}</div>
                            <div><strong>Contact Number:</strong> ${reportData.authorised_person_mobile || ""}</div>
                        </div>
                    </div>
                    <div class="signature-group">
                        <div><strong>Customer Signature:</strong></div>
                        <div class="signature-box">${customerImg}</div>
                        <div class="signature-details">
                            <div><strong>Name:</strong> ${reportData.customer_name || ""}</div>
                            <div><strong>Designation:</strong> ${reportData.customer_designation || ""}</div>
                            <div><strong>Contact Number:</strong> ${reportData.customer_mobile || ""}</div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </body>
    </html>
  `;
};

export const generateServiceReportPDF = async (
  reportData,
  productData,
  installData = null,
  trainees = [],
  options = {}
) => {
  try {
    const origin = getPdfSignatureOrigin(
      typeof window !== 'undefined' ? window.location.origin : ''
    );
    const logoUrl = getPdfLogoUrl();
    const assetOptions = { logoUrl, origin };

    const useInstallation = options.isInstallationLayout === true;
    const htmlContent = useInstallation
      ? generateInstallationHTMLTemplate(
          reportData,
          productData,
          installData,
          trainees,
          assetOptions
        )
      : generateHTMLTemplate(reportData, productData, assetOptions);

    // Render inside an isolated iframe so Tailwind v4 CSS (lab/oklch) cannot break html2canvas.
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '0';
    iframe.style.width = '794px';
    iframe.style.height = '1200px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    let canvas;
    try {
      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!iframeDoc) {
        throw new Error('Could not initialize PDF rendering frame.');
      }
      iframeDoc.open();
      iframeDoc.write(htmlContent);
      iframeDoc.close();

      // Wait briefly for logo/signature images to load before capturing.
      const imgs = Array.from(iframeDoc.images || []);
      await Promise.all(
        imgs.map(
          (img) =>
            new Promise((resolve) => {
              if (img.complete) {
                resolve();
                return;
              }
              const timer = setTimeout(resolve, 3000);
              img.addEventListener('load', () => { clearTimeout(timer); resolve(); }, { once: true });
              img.addEventListener('error', () => { clearTimeout(timer); resolve(); }, { once: true });
            })
        )
      );

      const contentWidthPx = 794;
      const contentHeightPx = Math.max(
        Math.ceil(iframeDoc.body.getBoundingClientRect().height),
        iframeDoc.body.scrollHeight,
        1
      );
      iframe.style.height = `${contentHeightPx + 40}px`;

      canvas = await html2canvas(iframeDoc.body, {
        scale: useInstallation ? 1.15 : 1.2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: '#ffffff',
        width: contentWidthPx,
        height: contentHeightPx,
        windowWidth: contentWidthPx,
        windowHeight: contentHeightPx,
      });
    } finally {
      iframe.remove();
    }

    // Create PDF from canvas - SINGLE PAGE
    const imgData = canvas.toDataURL('image/jpeg', 0.7);
    const pdf = new jsPDF('p', 'mm', 'a4');

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 8;
    const contentWidth = pageWidth - margin * 2;
    let contentHeight = (canvas.height * contentWidth) / canvas.width;
    const maxPageContentHeight = pageHeight - margin * 2;

    let finalWidth = contentWidth;
    let finalHeight = contentHeight;

    if (contentHeight > maxPageContentHeight) {
      finalHeight = maxPageContentHeight;
      finalWidth = (canvas.width * finalHeight) / canvas.height;
    }

    const xOffset = (pageWidth - finalWidth) / 2;
    const yOffset = margin;
    pdf.addImage(imgData, 'JPEG', xOffset, yOffset, finalWidth, finalHeight);


    return pdf;
  } catch (error) {
    console.error('Error generating PDF:', error);
    throw error;
  }
};

export const downloadPDF = (pdf, filename) => {
  const name = filename || "service-report.pdf";
  try {
    if (typeof pdf.save === "function") {
      pdf.save(name);
      return;
    }
  } catch {
    /* fall through to blob download */
  }
  const blob = pdf.output("blob");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};  