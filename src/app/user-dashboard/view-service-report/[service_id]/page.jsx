"use client";

import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import dayjs from "dayjs";
import { generateServiceReportPDF, downloadPDF } from "@/utils/pdfGenerator";
import { getSignatureImageSrcNoCache } from "@/utils/signatureUrl";
import { isInstallationReportLayout } from "@/utils/reportLayout";
import ServiceReportPrintModal from "@/components/services/ServiceReportPrintModal";
import {
  getCompletionImageSrc,
  parseCompletionImageList,
} from "@/components/services/serviceCompletionImageUtils";
import "./print.css";

const CHECKLIST_ITEMS = [
  "Voltage (V)",
  "Condition of Motor",
  "Check Squeegee blades / Adjust",
  "Amperages (Amps)",
  "Greasing Cleaned / Done",
  "Condition of Handle",
  "Switches Checked",
  "Filters Cleaned / Checked",
  "Condition of Wheels",
  "Condition of Elec Cable",
  "Condition of Belt",
  "Check Oil / TOP UP Done",
  "Fuse Checked",
  "Condition of Coupling / Drive Disk",
  "Check Battery Condition / Electrolyte",
  "Condition of Carbon Brush",
  "Condition of Rubber Brush",
  "Check Brush Condition",
];

const formatDate = (date) => {
  return date ? dayjs(date).format("YYYY-MM-DD") : "-";
};

const resolvePhotoUrl = (filePath) => {
  const src = getCompletionImageSrc(filePath);
  if (!src) return "";
  if (src.startsWith("/")) {
    return `${typeof window !== "undefined" ? window.location.origin : ""}${src}`;
  }
  return src;
};

const buildPhotosPrintSection = (preImages, postImages, serviceId, serialNumber) => {
  const mapPhotos = (paths) =>
    paths.map((path, index) => {
      const fileName = path.split("/").pop() || `Photo ${index + 1}`;
      return { label: fileName, url: resolvePhotoUrl(path) };
    });

  const preResolved = mapPhotos(preImages);
  const postResolved = mapPhotos(postImages);

  const renderPhotoItem = (item, title) =>
    `<figure class="print-photo-item">
      <div class="print-photo-frame">
        <img src="${item.url}" alt="${title} ${item.label}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <div class="print-photo-placeholder" style="display:none">${item.label}</div>
      </div>
      <figcaption>${item.label}</figcaption>
    </figure>`;

  const renderSection = (title, items) => {
    if (!items.length) {
      return `<div class="print-photo-section"><h3>${title}</h3><p class="print-photo-empty">No photos available.</p></div>`;
    }
    const grid = items.map((item) => renderPhotoItem(item, title)).join("");
    return `<div class="print-photo-section"><h3>${title}</h3><div class="print-photo-grid">${grid}</div></div>`;
  };

  const section = document.createElement("div");
  section.id = "print-photos";
  section.className = "print-photos-page";
  section.innerHTML = `
    <h2 class="print-photos-title">SERVICE PHOTOS</h2>
    <p class="print-photos-meta">Service ID: ${serviceId} | Serial: ${serialNumber || "-"}</p>
    <div class="print-photos-row">
      ${renderSection("Pre-Completion Photos", preResolved)}
      ${renderSection("Post-Completion Photos", postResolved)}
    </div>
  `;

  return section;
};

export default function ViewServiceReport({ params }) {
  const [report, setReport] = useState(null);
  const [product, setProduct] = useState(null);
  const [install, setInstall] = useState({});
  const [loading, setLoading] = useState(true);
  const [trainees, setTrainees] = useState([]);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [printMode, setPrintMode] = useState("withImages");
  const [isPrinting, setIsPrinting] = useState(false);
  /** Busts signature image URL when API returns fresh rows (avoids blank image until pm2 restart). */
  const [sigBust, setSigBust] = useState(0);
  const autoPrintTriggered = useRef(false);

  const { service_id } = React.use(params);
  const searchParams = useSearchParams();
  const reportId = searchParams.get("reportId");

  const preImages = parseCompletionImageList(report?.pre_completion);
  const postImages = parseCompletionImageList(report?.after_completion);
  const hasPhotos = preImages.length > 0 || postImages.length > 0;

  const installationLayout = isInstallationReportLayout(
    report?.complaint_summary
  );
  const showLegacyInstallationExtras = Boolean(
    report &&
      report.service_type === "INSTALLATION" &&
      !installationLayout
  );

  useEffect(() => {
    const fetchReport = async () => {
      try {
        const apiUrl = reportId
          ? `/api/service-records/${service_id}?reportId=${reportId}`
          : `/api/service-records/${service_id}`;
        const res = await fetch(apiUrl, {
          cache: "no-store",
        });
        const data = await res.json();
        setSigBust(
          typeof data.fetchedAt === "number" ? data.fetchedAt : Date.now()
        );
        setReport(data.record || {});
        setProduct(data.product || {});
        setInstall(data.install || {});
        console.log("this is the data:", data);
        if (data.install) {
          const transformedTrainees = transformTraineeData(data.install);
          setTrainees(transformedTrainees);
        }
      } catch (error) {
        console.error("Failed to fetch report:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchReport();
  }, [service_id, reportId]);

  const transformTraineeData = (installData) => {
    const names = installData.trainee_names
      ? installData.trainee_names.split(",")
      : [];
    const designations = installData.trainee_departments
      ? installData.trainee_departments.split(",")
      : [];
    const contacts = installData.trainee_contacts
      ? installData.trainee_contacts.split(",")
      : [];

    const traineesArray = [];
    for (let i = 0; i < names.length; i++) {
      traineesArray.push({
        id: i, // Use index as a temporary key if no unique ID is available
        name: names[i] ? names[i].trim() : "",
        designation: designations[i] ? designations[i].trim() : "",
        contact: contacts[i] ? contacts[i].trim() : "",
      });
    }
    return traineesArray;
  };
  const compressImagesInClone = async (
    container,
    { maxSize = 480, quality = 0.82 } = {}
  ) => {
    const images = Array.from(container.querySelectorAll("img"));
    await Promise.all(
      images.map(
        (img) =>
          new Promise((resolve) => {
            const src = img.getAttribute("src");
            if (!src || src.startsWith("data:image/jpeg")) {
              resolve();
              return;
            }
            const original = document.createElement("img");
            original.crossOrigin = "anonymous";
            original.onload = () => {
              try {
                const scale = Math.min(
                  1,
                  maxSize /
                    Math.max(original.naturalWidth, original.naturalHeight)
                );
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(original.naturalWidth * scale);
                canvas.height = Math.round(original.naturalHeight * scale);
                canvas
                  .getContext("2d")
                  .drawImage(original, 0, 0, canvas.width, canvas.height);
                img.setAttribute("src", canvas.toDataURL("image/jpeg", quality));
              } catch {
                // keep original if canvas fails
              }
              resolve();
            };
            original.onerror = resolve;
            original.src = src;
          })
      )
    );
  };

  const handlePrint = async (includeImages = false) => {
    setShowPrintModal(false);
    setIsPrinting(true);

    let photosEl = null;
    let cleanedUp = false;

    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      if (photosEl?.parentNode) {
        photosEl.parentNode.removeChild(photosEl);
      }
      photosEl = null;
      setIsPrinting(false);
      window.removeEventListener("afterprint", cleanup);
    };

    try {
      const printRoot = document.getElementById("print-root");
      if (!printRoot) {
        alert("Report is still loading. Please try again.");
        setIsPrinting(false);
        return;
      }

      if (includeImages && hasPhotos) {
        photosEl = buildPhotosPrintSection(
          preImages,
          postImages,
          report.service_id,
          report.serial_number
        );
        const photosSlot = document.getElementById("print-photos-slot");
        (photosSlot || printRoot).appendChild(photosEl);
        await compressImagesInClone(photosEl, {
          maxSize: 480,
          quality: 0.82,
        });
      }

      window.addEventListener("afterprint", cleanup);
      setTimeout(cleanup, 5000);
      window.print();
    } catch (error) {
      console.error("Print failed:", error);
      alert("Failed to open print. Please try again.");
      cleanup();
    }
  };

  const openPrintModal = () => {
    setPrintMode(hasPhotos ? "withImages" : "reportOnly");
    setShowPrintModal(true);
  };

  const confirmPrint = () => {
    handlePrint(printMode === "withImages");
  };

  const handleImagesUpdated = (pre, after) => {
    setReport((prev) => ({
      ...prev,
      pre_completion: pre,
      after_completion: after,
    }));
    setPrintMode("withImages");
  };

  useEffect(() => {
    if (loading || !report || autoPrintTriggered.current) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("autoPrint") !== "1") return;

    autoPrintTriggered.current = true;
    const mode = params.get("printMode");
    const includeImages =
      mode === "withImages" && hasPhotos;
    handlePrint(includeImages);
  }, [loading, report, hasPhotos]);

  const handleDownloadPDF = async () => {
    if (!report || !product) return;

    setIsGeneratingPDF(true);
    try {
      const pdfData = {
        service_id: report.service_id,
        serial_number: report.serial_number,
        status: report.status,
        complaint_date: report.complaint_date,
        complaint_number: report.complaint_number,
        service_type: report.service_type,
        reg_date: report.reg_date,
        completed_date: report.completed_date,
        checklist: report.checklist,
        nature_of_complaints: report.nature_of_complaints,
        observation: report.observation,
        action_taken: report.action_taken,
        complaint_summary: report.complaint_summary,
        completion_remark: report.completion_remark,
        replaced: report.replaced,
        to_be_replaced: report.to_be_replaced,
        service_rate: report.service_rate,
        feedback: report.feedback,
        authorised_person_name: report.authorised_person_name,
        authorised_person_designation: report.authorised_person_designation,
        authorised_person_mobile: report.authorised_person_mobile,
        authorised_person_sign: report.authorised_person_sign,
        customer_name: report.customer_name,
        customer_designation: report.customer_designation,
        customer_mobile: report.customer_mobile,
        customer_sign: report.customer_sign,
      };

      const productData = {
        product_name: product.product_name,
        model: product.model,
        customer_name: product.customer_name,
        email: product.email,
        contact: product.contact,
        customer_address: product.customer_address,
        installed_address: product.installed_address,
        installation_date: product.installation_date,
        invoice_number: product.invoice_number,
        invoice_date: product.invoice_date,
        contact_person: product.contact_person || product.site_person || "",
        site_person: product.site_person || "",
      };

      const pdfInstallationLayout = isInstallationReportLayout(
        report.complaint_summary
      );
      let installData = null;
      if (pdfInstallationLayout) {
        installData = install
          ? {
              installation_date: install.installation_date,
              defects_on_inspection: install.defects_on_inspection,
              engineer_remarks: install.engineer_remarks,
              service_rating: install.service_rating,
              customer_feedback: install.customer_feedback,
            }
          : {};
      } else if (report.service_type === "INSTALLATION" && install) {
        installData = {
          defects_on_inspection: install.defects_on_inspection,
          engineer_remarks: install.engineer_remarks,
        };
      }

      console.log("🔍 PDF Data Debug:", {
        pdfData,
        productData,
        installData,
        trainees,
        checklist: report.checklist,
        service_rate: report.service_rate,
      });

      const pdf = await generateServiceReportPDF(
        pdfData,
        productData,
        installData,
        trainees,
        { isInstallationLayout: pdfInstallationLayout }
      );
      const filename = pdfInstallationLayout
        ? `Installation_Report_${report.service_id}_${dayjs().format("YYYY-MM-DD")}.pdf`
        : `Service_Report_${report.service_id}_${dayjs().format("YYYY-MM-DD")}.pdf`;
      
      downloadPDF(pdf, filename);
    } catch (error) {
      console.error("Error generating PDF:", error);
      alert("Failed to generate PDF. Please try again.");
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-lg">
        Loading report...
      </div>
    );
  }

  if (!report) {
    return (
      <div className="min-h-screen flex items-center justify-center text-red-500 font-semibold">
        Report not found.
      </div>
    );
  }

  return (
    <div className="print-page-wrapper min-h-screen bg-gray-100 p-2 sm:p-4 md:p-8 flex items-center justify-center">
      <div className="print-card bg-white border border-gray-200 shadow-xl rounded-lg p-4 sm:p-6 w-full md:max-w-6xl">
        <div id="print-root">
        <div id="print-content">
          {/* Header */}
          <header className="flex flex-col sm:flex-row items-center justify-between mb-4 sm:mb-8 pb-2 sm:pb-4 border-b-2 border-gray-200 text-center sm:text-left">
            <div className="mb-2 sm:mb-0 sm:w-1/4 flex-shrink-0">
              <Image
                src="/images/logo.png"
                alt="Dynaclean Industries Logo"
                width={120}
                height={120}
                className="mx-auto sm:mx-0"
              />
            </div>
            <div className="sm:w-3/4">
              <h1 className="text-xl sm:text-3xl font-bold text-red-700">
                DYNACLEAN INDUSTRIES
              </h1>
              <address className="not-italic text-xs sm:text-sm text-gray-600 mt-1 sm:mt-2">
                1ST Floor, 13-B, Kattabomman Street, Gandhi Nagar Main Road,
                Gandhi Nagar, Ganapathy, Coimbatore, Tamil Nadu, Pin: 641006.
              </address>
              <div className="text-xs sm:text-sm text-gray-600 mt-1 sm:mt-2">
                <p>
                  Email:{" "}
                  <a
                    href="mailto:service@dynacleanindustries.com"
                    className="text-blue-600 hover:underline"
                  >
                    service@dynacleanindustries.com
                  </a>
                  ,{" "}
                  <a
                    href="mailto:sales@dynacleanindustries.com"
                    className="text-blue-600 hover:underline"
                  >
                    sales@dynacleanindustries.com
                  </a>
                </p>
                <p>Phone: 011-45143666, +91-9205551085, +91-7982456944</p>
              </div>
            </div>
          </header>

          {/* Report Title */}
          <h2
            className={`text-2xl sm:text-3xl font-bold text-center text-gray-800 my-4 sm:my-6 ${
              installationLayout
                ? "underline decoration-2 underline-offset-4"
                : ""
            }`}
          >
            {installationLayout ? "INSTALLATION REPORT" : "SERVICE REPORT"}
          </h2>

          {/* Info Grid (Responsive) */}
          {installationLayout ? (
            <div className="mb-6 p-4 border rounded-md bg-gray-50">
              <h3 className="text-lg font-semibold mb-3">GENERAL INFORMATION</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-2 gap-x-6">
                <ReadRow
                  label="Installation Date"
                  value={formatDate(
                    install?.installation_date ||
                      product.installation_date ||
                      report.completed_date
                  )}
                />
                <ReadRow
                  label="Report ID"
                  value={report.report_db_id || reportId || "—"}
                />
                <ReadRow label="Customer Name" value={product.customer_name} />
                <ReadRow label="Address" value={product.customer_address} />
                <ReadRow
                  label="Installation Address"
                  value={product.installed_address}
                />
                <ReadRow
                  label="Invoice Date"
                  value={formatDate(product.invoice_date)}
                />
                <ReadRow label="Invoice Number" value={product.invoice_number} />
                <ReadRow label="Serial" value={report.serial_number} />
                <ReadRow
                  label="Contact Person"
                  value={product.contact_person || product.site_person}
                />
                <ReadRow label="Product Name" value={product.product_name} />
                <ReadRow label="Contact Number" value={product.contact} />
                <ReadRow label="Model" value={product.model} />
                <ReadRow label="Email" value={product.email} />
              </div>
            </div>
          ) : (
            <div className="mb-6 p-4 border rounded-md bg-gray-50">
              <h3 className="text-lg font-semibold mb-3">
                PRODUCT & CUSTOMER DETAILS
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-2 gap-x-6">
                <ReadRow label="Service ID" value={report.service_id} />
                <ReadRow
                  label="Service Date"
                  value={formatDate(report.complaint_date)}
                />
                <ReadRow
                  label="Complaint Number"
                  value={report.complaint_number}
                />
                <ReadRow label="Service Type" value={report.service_type} />
                <ReadRow label="Serial Number" value={report.serial_number} />
                <ReadRow label="Status" value={report.status} />
                <ReadRow
                  label="Registration Date"
                  value={formatDate(report.reg_date)}
                />
                <ReadRow
                  label="Completed Date"
                  value={formatDate(report.completed_date)}
                />
                <ReadRow label="Product Name" value={product.product_name} />
                <ReadRow label="Model" value={product.model} />
                <ReadRow label="Customer Name" value={product.customer_name} />
                <ReadRow label="Email" value={product.email} />
                <ReadRow label="Contact" value={product.contact} />
                <ReadRow
                  label="Customer Address"
                  value={product.customer_address}
                />
                <ReadRow
                  label="Installed Address"
                  value={product.installed_address}
                />
                <ReadRow
                  label="Installation Date"
                  value={formatDate(product.installation_date)}
                />
                <ReadRow label="Invoice Number" value={product.invoice_number} />
                <ReadRow
                  label="Invoice Date"
                  value={formatDate(product.invoice_date)}
                />
              </div>
            </div>
          )}

          {/* Checklist (Responsive) */}
          {!installationLayout && (
            <div className="checklist-table mb-6 p-4 border rounded-md bg-gray-50">
              <h3 className="text-base font-bold mb-3 uppercase tracking-wide text-gray-900">
                {SERVICE_SPARES_SECTION_LABEL}
              </h3>
              {parseChecklistCsv(report?.checklist).length > 0 ? (
                <ul className="mb-4 space-y-2 text-sm text-gray-800">
                  {parseChecklistCsv(report?.checklist).map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="text-green-700 font-semibold">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-2 text-sm">
                {SERVICE_SPARES_ITEMS.map((item) => (
                  <div key={item} className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      checked={isChecklistItemSelected(report?.checklist, item)}
                      readOnly
                      className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
                    />
                    <span className="text-gray-900 leading-snug">{item}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* new part for the details */}

          {showLegacyInstallationExtras && (
            <>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Defects Found on Inspection
                </label>
                <p className="w-full rounded-lg border border-gray-300 p-2 text-sm text-gray-900 bg-gray-50 break-words">
                  {install.defects_on_inspection || "N/A"}
                </p>
              </div>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Engineer's Remark
                </label>
                <p className="w-full rounded-lg border border-gray-300 p-2 text-sm text-gray-900 bg-gray-50 break-words">
                  {install.engineer_remarks || "N/A"}
                </p>
              </div>
              <div className=" mx-auto bg-white shadow-xl rounded-lg p-4 sm:p-6 mt-6">
                <h3 className="text-xl font-semibold text-gray-800 mb-4">
                  Trainees Present
                </h3>
                <div className="overflow-x-auto">
                  <table
                    className="min-w-full text-left border-collapse"
                    id="traineesTable"
                  >
                    <thead className="bg-gray-200">
                      <tr>
                        <th className="p-2 sm:p-3 text-sm font-semibold text-gray-700 uppercase tracking-wider border-b-2 border-gray-300 rounded-tl-lg">
                          S. No.
                        </th>
                        <th className="p-2 sm:p-3 text-sm font-semibold text-gray-700 uppercase tracking-wider border-b-2 border-gray-300">
                          Name of Trainees
                        </th>
                        <th className="p-2 sm:p-3 text-sm font-semibold text-gray-700 uppercase tracking-wider border-b-2 border-gray-300">
                          Designation
                        </th>
                        <th className="p-2 sm:p-3 text-sm font-semibold text-gray-700 uppercase tracking-wider border-b-2 border-gray-300 rounded-tr-lg">
                          Contact No.
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {trainees.length > 0 ? (
                        trainees.map((trainee, index) => (
                          <tr
                            key={trainee.id || index}
                            className="border-b border-gray-200 hover:bg-gray-100 transition-colors duration-200"
                          >
                            <td className="p-2 sm:p-3 text-gray-600">
                              {index + 1}
                            </td>
                            <td className="p-2 sm:p-3 text-gray-800">
                              {trainee.name}
                            </td>
                            <td className="p-2 sm:p-3 text-gray-800">
                              {trainee.designation}
                            </td>
                            <td className="p-2 sm:p-3 text-gray-800">
                              {trainee.contact}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan="4"
                            className="p-4 text-center text-gray-500"
                          >
                            No trainees recorded for this installation.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* end of new part */}

          {installationLayout && (
            <>
              <div className="mb-6 p-4 border rounded-md bg-gray-50">
                <h3 className="text-lg font-semibold mb-3">
                  SERVICE RENDERED: INSTALLATION AND DEMONSTRATION
                </h3>
                <p className="text-sm text-gray-800 mb-3">
                  <span className="font-semibold">Status of Installation: </span>
                  {String(report.status || "").toUpperCase() === "COMPLETED"
                    ? "Complete"
                    : "Incomplete"}
                </p>
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Defects found on inspection (if any)
                  </label>
                  <p className="w-full rounded-lg border border-gray-300 p-2 text-sm text-gray-900 bg-white break-words">
                    {install?.defects_on_inspection || "N/A"}
                  </p>
                </div>
                <div className="mb-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Engineer&apos;s Remarks
                  </label>
                  <p className="w-full rounded-lg border border-gray-300 p-2 text-sm text-gray-900 bg-white break-words">
                    {install?.engineer_remarks || "N/A"}
                  </p>
                </div>
              </div>

              <div className="mb-6 p-4 border rounded-md bg-gray-50">
                <h3 className="text-lg font-semibold mb-3">
                  CUSTOMER TRAINING AND DEMONSTRATION RECORD
                </h3>
                <div className="overflow-x-auto mb-4">
                  <table className="min-w-full text-left border-collapse border border-gray-300 text-sm">
                    <thead className="bg-gray-200">
                      <tr>
                        <th className="p-2 border border-gray-300">S. No.</th>
                        <th className="p-2 border border-gray-300">
                          NAME OF TRAINEES
                        </th>
                        <th className="p-2 border border-gray-300">DESIGNATION</th>
                        <th className="p-2 border border-gray-300">CONTACT NO.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trainees.length > 0 ? (
                        trainees.map((trainee, index) => (
                          <tr key={trainee.id || index}>
                            <td className="p-2 border border-gray-300">
                              {index + 1}
                            </td>
                            <td className="p-2 border border-gray-300">
                              {trainee.name}
                            </td>
                            <td className="p-2 border border-gray-300">
                              {trainee.designation}
                            </td>
                            <td className="p-2 border border-gray-300">
                              {trainee.contact}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td
                            colSpan={4}
                            className="p-4 text-center text-gray-500 border border-gray-300"
                          >
                            No trainees recorded.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                  <ReadRow label="Service Rating" value={report.service_rate} />
                  <ReadRow
                    label="Customer Feedback"
                    value={
                      report.feedback || install?.customer_feedback || "-"
                    }
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 signature-wrapper">
                  <div>
                    <h3 className="text-lg font-semibold mb-3">
                      Authorized Person (Engineer)
                    </h3>
                    {report.authorised_person_sign &&
                      getSignatureImageSrcNoCache(
                        report.authorised_person_sign,
                        sigBust
                      ) && (
                        <img
                          src={getSignatureImageSrcNoCache(
                            report.authorised_person_sign,
                            sigBust
                          )}
                          alt="Engineer Signature"
                          className="w-full h-auto object-contain border border-gray-300 rounded-md mb-4"
                          loading="eager"
                          decoding="async"
                        />
                      )}
                    <ReadRow
                      label="Name"
                      value={report.authorised_person_name || "N/A"}
                    />
                    <ReadRow
                      label="Designation"
                      value={report.authorised_person_designation}
                    />
                    <ReadRow
                      label="Mobile"
                      value={report.authorised_person_mobile}
                    />
                  </div>
                  <div>
                    <h3 className="text-lg font-semibold mb-3">Customer</h3>
                    {report.customer_sign &&
                      getSignatureImageSrcNoCache(
                        report.customer_sign,
                        sigBust
                      ) && (
                        <img
                          src={getSignatureImageSrcNoCache(
                            report.customer_sign,
                            sigBust
                          )}
                          alt="Customer Signature"
                          className="w-full h-auto object-contain border border-gray-300 rounded-md mb-4"
                          loading="eager"
                          decoding="async"
                        />
                      )}
                    <ReadRow label="Name" value={report.customer_name || "N/A"} />
                    <ReadRow
                      label="Designation"
                      value={report.customer_designation}
                    />
                    <ReadRow label="Mobile" value={report.customer_mobile} />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Service Rendered (Responsive) */}
          {!installationLayout && (
          <>
          <div className="mb-6 p-4 border rounded-md bg-gray-50">
            <h3 className="text-lg font-semibold mb-3">SERVICE RENDERED</h3>
            <div className="grid grid-cols-1 gap-4">
              <ReadRow
                label="Nature of Complaint"
                value={report.nature_of_complaints}
              />
              <ReadRow label="Observation" value={report.observation} />
              <ReadRow label="Action Taken" value={report.action_taken} />
              <ReadRow
                label="Complaint Summary"
                value={report.complaint_summary}
              />
              <ReadRow
                label="Completion Remark"
                value={report.completion_remark}
              />
            </div>
          </div>

          {/* Spare Parts & Feedback (Responsive) */}
          <div className="mb-6 p-4 border rounded-md">
            <h3 className="text-lg font-semibold mb-3">SPARE PARTS DETAILS</h3>
            {/* Desktop Table View */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-300 border border-gray-400 text-sm">
                <thead className="bg-gray-200">
                  <tr>
                    <th className="border px-2 py-1">S. No.</th>
                    <th className="border px-2 py-1">REPLACED</th>
                    <th className="border px-2 py-1">TO BE REPLACED</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {(() => {
                    const replacedItems = report.replaced ? report.replaced.split(',').map(item => item.trim()).filter(item => item) : [];
                    const toBeReplacedItems = report.to_be_replaced ? report.to_be_replaced.split(',').map(item => item.trim()).filter(item => item) : [];
                    const maxRows = Math.max(replacedItems.length, toBeReplacedItems.length);
                    
                    if (maxRows === 0) {
                      return (
                        <tr>
                          <td className="border px-2 py-1">1</td>
                          <td className="border px-2 py-1">-</td>
                          <td className="border px-2 py-1">-</td>
                        </tr>
                      );
                    }
                    
                    return Array.from({ length: maxRows }, (_, index) => (
                      <tr key={index}>
                        <td className="border px-2 py-1">{index + 1}</td>
                        <td className="border px-2 py-1">
                          {replacedItems[index] || "-"}
                        </td>
                        <td className="border px-2 py-1">
                          {toBeReplacedItems[index] || "-"}
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>

            {/* Mobile View as stacked cards */}
            <div className="sm:hidden grid grid-cols-1 gap-4">
              <div className="border rounded p-3">
                <label className="text-sm font-medium text-gray-600 mb-2 block">Replaced Items:</label>
                {report.replaced ? (
                  <ul className="list-disc list-inside space-y-1">
                    {report.replaced.split(',').map((item, index) => (
                      <li key={index} className="text-sm text-gray-900">
                        {item.trim()}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-gray-900">-</p>
                )}
              </div>
              <div className="border rounded p-3">
                <label className="text-sm font-medium text-gray-600 mb-2 block">To Be Replaced Items:</label>
                {report.to_be_replaced ? (
                  <ul className="list-disc list-inside space-y-1">
                    {report.to_be_replaced.split(',').map((item, index) => (
                      <li key={index} className="text-sm text-gray-900">
                        {item.trim()}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-gray-900">-</p>
                )}
              </div>
            </div>

            <div className="mt-6">
              <h3 className="text-lg font-semibold mb-3">FEEDBACK</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ReadRow label="Service Rating" value={report.service_rate} />
                <ReadRow label="Customer Feedback" value={report.feedback} />
              </div>
            </div>
          </div>

          {/* Signatures (Responsive) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 mb-6 signature-wrapper">
            <div>
              <h3 className="text-lg font-semibold mb-3">
                Authorized Person (Engineer)
              </h3>
              {report.authorised_person_sign &&
                getSignatureImageSrcNoCache(
                  report.authorised_person_sign,
                  sigBust
                ) && (
                <img
                  src={getSignatureImageSrcNoCache(
                    report.authorised_person_sign,
                    sigBust
                  )}
                  alt="Engineer Signature"
                  className="w-full h-auto object-contain border border-gray-300 rounded-md mb-4"
                  loading="eager"
                  decoding="async"
                />
              )}
              <ReadRow
                label="Name"
                value={report.authorised_person_name || "N/A"}
              />
              <ReadRow
                label="Designation"
                value={report.authorised_person_designation}
              />
              <ReadRow label="Mobile" value={report.authorised_person_mobile} />
            </div>

            <div>
              <h3 className="text-lg font-semibold mb-3">Customer</h3>
              {report.customer_sign &&
                getSignatureImageSrcNoCache(report.customer_sign, sigBust) && (
                <img
                  src={getSignatureImageSrcNoCache(report.customer_sign, sigBust)}
                  alt="Customer Signature"
                  className="w-full h-auto object-contain border border-gray-300 rounded-md mb-4"
                  loading="eager"
                  decoding="async"
                />
              )}
              <ReadRow label="Name" value={report.customer_name || "N/A"} />
              <ReadRow
                label="Designation"
                value={report.customer_designation}
              />
              <ReadRow label="Mobile" value={report.customer_mobile} />
            </div>
          </div>
          </>
          )}
          <div id="print-photos-slot" />
        </div>
        </div>

        {/* Print and Download Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center sm:justify-end mt-8 no-print">
          <button
            type="button"
            onClick={openPrintModal}
            disabled={isPrinting}
            className="w-full sm:w-auto px-6 py-3 bg-blue-600 text-white font-semibold rounded-md shadow-lg hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition duration-150 ease-in-out disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {isPrinting ? "Preparing Print..." : "Print Report"}
          </button>
          <button
            type="button"
            onClick={handleDownloadPDF}
            disabled={isGeneratingPDF}
            className="w-full sm:w-auto px-6 py-3 bg-green-600 text-white font-semibold rounded-md shadow-lg hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500 transition duration-150 ease-in-out disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {isGeneratingPDF ? "Generating PDF..." : "Download PDF"}
          </button>
        </div>

        <ServiceReportPrintModal
          isOpen={showPrintModal}
          onClose={() => setShowPrintModal(false)}
          printMode={printMode}
          setPrintMode={setPrintMode}
          hasPhotos={hasPhotos}
          onConfirm={confirmPrint}
          isPrinting={isPrinting}
          reportId={report?.report_db_id || reportId}
          reportDate={
            report?.completed_date ? formatDate(report.completed_date) : ""
          }
          serviceId={service_id}
          preCompletion={report?.pre_completion}
          afterCompletion={report?.after_completion}
          onImagesUpdated={handleImagesUpdated}
        />
      </div>
    </div>
  );
}

const ReadRow = ({ label, value }) => (
  <div className="flex flex-col">
    <label className="text-xs sm:text-sm font-medium text-gray-600">
      {label}:
    </label>
    <p className="text-sm sm:text-base text-gray-900 font-medium">
      {value || "-"}
    </p>
  </div>
);
