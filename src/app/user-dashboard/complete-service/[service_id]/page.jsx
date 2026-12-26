// app/complete-service/[service_id]/page.jsx
import { getDbConnection } from "@/lib/db";
import Image from "next/image";
import dayjs from "dayjs";
import ServiceForm from "./ServiceForm";
import PdfDownloadButton from "./PdfDownloadButton";
import UpdateReportButton from "@/components/UpdateReportButton";
import { getCompletionFileSrc } from "@/utils/signatureUrl";
import { ensureIncompleteServiceReportsTable } from "@/lib/ensureIncompleteServiceReportsTable";
import { mapIncompleteRowToSparesSnapshot } from "@/lib/incompleteSparesFormSnapshot";

export const dynamic = "force-dynamic";

export default async function CompleteServicePage({ params }) {
  const { service_id } = await params;
  const serviceId = service_id;
  const conn = await getDbConnection();

  const [[service]] = await conn.execute(
    "SELECT * FROM service_records WHERE service_id = ?",
    [serviceId],
  );

  let incompleteServiceType = null;
  let incompleteSparesSnapshot = null;
  try {
    await ensureIncompleteServiceReportsTable(conn);
    const [[incompleteRow]] = await conn.execute(
      `SELECT service_type
       FROM incomplete_service_reports
       WHERE service_id = ? ORDER BY id DESC LIMIT 1`,
      [serviceId],
    );
    incompleteServiceType = incompleteRow?.service_type ?? null;

    const [[sparesRow]] = await conn.execute(
      `SELECT
         checklist, nature_of_complaint, observation, action_taken,
         engineer_notes, engineer_remarks, spare_replaced, spare_to_be_replaced,
         trainees_json, defects_on_inspection, service_rating, customer_feedback,
         status_note, authorized_person_name, authorized_person_designation,
         authorized_person_mobile, authorized_person_sign,
         customer_name, customer_designation, customer_mobile, customer_sign,
         latitude, longitude, location_address
       FROM incomplete_service_reports
       WHERE service_id = ?
         AND UPPER(TRIM(pending_status)) IN (
           'REQUIRES THE SPARES',
           'PENDING FOR SPARES'
         )
       ORDER BY id DESC
       LIMIT 1`,
      [serviceId],
    );
    incompleteSparesSnapshot = mapIncompleteRowToSparesSnapshot(sparesRow);
  } catch {
    // Table may not exist on older DBs until first incomplete save / migration.
  }

  const [[product]] = await conn.execute(
    "SELECT * FROM warranty_products WHERE serial_number = ?",
    [service?.serial_number],
  );

  const isNewReport = true;

  const warrantyExpiry = product?.installation_date
    ? dayjs(product.installation_date)
        .add(product.warranty_period, "month")
        .format("DD-MM-YYYY")
    : "N/A";

  const attachments = service?.attachments
    ? service.attachments.split(",")
    : [];

  const combinedServiceData = {
    ...service,
    product,
    warrantyExpiry,
    isNewReport,
    incomplete_service_type: incompleteServiceType,
    incomplete_spares_snapshot: incompleteSparesSnapshot,
  };

  return (
    <div className="p-1 sm:p-6 max-w-5xl mx-auto space-y-4 sm:space-y-8 border-0 sm:border">
      <div className="mt-2 sm:mt-8">
        <UpdateReportButton serviceId={serviceId} />
      </div>
      <div id="service-page-content">
        <header className="flex flex-col sm:flex-row items-center justify-between mb-8 pb-4  ">
          <div className="mb-4 sm:mb-0 sm:w-1/4 flex-shrink-0 ">
            <Image
              src="/images/logo.png"
              alt="Dynaclean Industries Logo"
              width={120}
              height={120}
              className="mx-auto sm:mx-0"
            />
          </div>
          <div className="sm:w-3/4 text-center sm:text-right">
            <h1
              className="text-l md:text-2xl sm:text-3xl font-bold"
              style={{ color: "#B91C1C" }} // ✅ red in HEX
            >
              DYNACLEAN INDUSTRIES
            </h1>

            <address
              className="not-italic text-sm text-gray-600 mt-2"
              style={{ color: "#4B5563" }}
            >
              1ST Floor, 13-B, Kattabomman Street, Gandhi Nagar Main Road,
              Gandhi Nagar, Ganapathy, Coimbatore, Tamil Nadu, Pin: 641006.
            </address>
            <div
              className="text-sm text-gray-600 mt-2"
              style={{ color: "#4B5563" }}
            >
              <p>
                Email:{" "}
                <a
                  href="mailto:service@dynacleanindustries.com"
                  className="hover:underline"
                  style={{ color: "#2563EB" }} // ✅ blue in HEX
                >
                  service@dynacleanindustries.com
                </a>
                ,{" "}
                <a
                  href="mailto:sales@dynacleanindustries.com"
                  className="hover:underline"
                  style={{ color: "#2563EB" }}
                >
                  sales@dynacleanindustries.com
                </a>
              </p>
              <p>Phone: 011-45143666, +91-9205551085, +91-7982456944</p>
            </div>
          </div>
        </header>
        <div
          className="grid md:grid-cols-2 gap-4 sm:gap-6 bg-gray-50 p-3 sm:p-4 rounded shadow border w-full"
          style={{ backgroundColor: "#F9FAFB" }}
        >
          <div>
            <p>
              <strong>Service ID:</strong> {combinedServiceData.service_id}
            </p>
            <p>
              <strong>Customer Name:</strong>{" "}
              {combinedServiceData.product?.customer_name}
            </p>
            <p>
              <strong>Email:</strong> {combinedServiceData.product?.email}
            </p>
            <p>
              <strong>Contact:</strong> {combinedServiceData.product?.contact}
            </p>
            <p>
              <strong>Address:</strong>{" "}
              {combinedServiceData.product?.customer_address}
            </p>
            <p>
              <strong>Installed Address:</strong>{" "}
              {combinedServiceData.product?.installed_address}
            </p>
          </div>
          <div>
            <p>
              <strong>Product:</strong>{" "}
              {combinedServiceData.product?.product_name}
            </p>
            <p>
              <strong>Specification:</strong>{" "}
              {combinedServiceData.product?.specification}
            </p>
            <p>
              <strong>Model:</strong> {combinedServiceData.product?.model}
            </p>
            <p>
              <strong>Serial Number:</strong>{" "}
              {combinedServiceData.product?.serial_number}
            </p>
            <p>
              <strong>Invoice No:</strong>{" "}
              {combinedServiceData.product?.invoice_number}
            </p>
            <p>
              <strong>Invoice Date:</strong>{" "}
              {combinedServiceData.product?.invoice_date
                ? dayjs(combinedServiceData.product.invoice_date).format(
                    "DD-MM-YYYY",
                  )
                : "N/A"}
            </p>
            <p>
              <strong>Warranty Expiry:</strong>{" "}
              {combinedServiceData.warrantyExpiry}
            </p>
          </div>
        </div>
        <div
          className="bg-gray-100 p-4 rounded shadow"
          style={{ backgroundColor: "#F3F4F6" }}
        >
          <p>
            <strong>Complaint Summary:</strong>{" "}
            {combinedServiceData.complaint_summary}
          </p>
        </div>
        {attachments.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold">Attached Images</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-2">
              {attachments.map((img, index) => {
                const imgSrc = getCompletionFileSrc(img);
                if (!imgSrc) return null;
                return (
                  <Image
                    key={index}
                    src={imgSrc}
                    alt="Attached"
                    width={300}
                    height={200}
                    className="rounded border"
                    unoptimized={!imgSrc.startsWith("/")}
                  />
                );
              })}
            </div>
          </div>
        )}
        <ServiceForm service={combinedServiceData} />
      </div>

      {/* <PdfDownloadButton
        elementId="service-page-content"
        fileName={`service-report-${serviceId}.pdf`}
      /> */}
    </div>
  );
}
