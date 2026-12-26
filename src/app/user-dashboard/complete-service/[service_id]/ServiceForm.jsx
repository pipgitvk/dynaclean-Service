"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import SignaturePad from "signature_pad";
import toast from "react-hot-toast";
import dayjs from "dayjs";
import { generateServiceReportPDF, downloadPDF } from "@/utils/pdfGenerator";
import { getSignatureImageSrc } from "@/utils/signatureUrl";
import { isInstallationReportLayout } from "@/utils/reportLayout";
import {
  PENDING_STATUS_OPTIONS,
  pendingStatusFromStored,
  isSparesRelatedStatus,
} from "@/lib/servicePendingStatus";
import {
  SERVICE_SPARES_ITEMS,
  SERVICE_SPARES_SECTION_LABEL,
  isChecklistItemSelected,
  parseChecklistCsv,
} from "@/lib/serviceChecklistItems";
import {
  emptyNewReportFormFields,
  formFieldsFromSparesSnapshot,
  parseTraineesFromIncompleteJson,
  sparePartsFromIncompleteSnapshot,
} from "@/lib/incompleteSparesFormSnapshot";

const STATUS_REQUIRES_SPARES = "REQUIRES_THE_SPARES";
/** UI value → form `status` / incomplete `pending_status` = PENDING FOR SPARES */
const CHOICE_PENDING_FOR_SPARES = "PENDING_FOR_SPARES";

function isIncompleteCompletionChoice(choice) {
  return (
    choice === "NOT_COMPLETED" ||
    choice === STATUS_REQUIRES_SPARES ||
    choice === CHOICE_PENDING_FOR_SPARES
  );
}

function needsStatusNoteForChoice(choice) {
  return (
    choice === "NOT_COMPLETED" ||
    choice === STATUS_REQUIRES_SPARES ||
    choice === CHOICE_PENDING_FOR_SPARES
  );
}

const PENDING_REASON_OPTIONS = PENDING_STATUS_OPTIONS.filter(
  (opt) => opt.value !== "REQUIRES THE SPARES",
);

const signaturePadBoxClass =
  "rounded-lg border-2 border-gray-300 bg-gray-50 p-3 mb-4 shadow-sm";
const signatureCanvasWrapClass =
  "rounded-md bg-white border border-gray-200 overflow-hidden";
const signatureCanvasClass =
  "w-full h-[200px] touch-none cursor-crosshair block";
const signatureSectionTitleClass =
  "text-base font-bold text-gray-900 mb-3";

const FormInput = ({
  label,
  name,
  type = "text",
  value,
  onChange,
  readOnly = false,
  required = false,
  className = "",
  rows = 1,
}) => (
  <div className={`flex flex-col ${className}`}>
    <label htmlFor={name} className="block text-sm font-medium text-gray-700">
      {label}:
    </label>
    {type === "textarea" ? (
      <textarea
        id={name}
        name={name}
        value={value || ""}
        onChange={onChange}
        readOnly={readOnly}
        required={required}
        rows={rows}
        className="mt-1 block w-full p-2 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm disabled:bg-gray-100 disabled:text-gray-500"
      />
    ) : (
      <input
        id={name}
        type={type}
        name={name}
        value={value || ""}
        onChange={onChange}
        readOnly={readOnly}
        required={required}
        className="mt-1 block w-full p-2 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500 sm:text-sm disabled:bg-gray-100 disabled:text-gray-500"
      />
    )}
  </div>
);

function resolveFormReportLayout(service) {
  const incompleteType = String(service.incomplete_service_type || "")
    .trim()
    .toUpperCase();
  if (incompleteType === "COMPLAINT") return false;
  if (incompleteType === "INSTALLATION") return true;
  return (
    isInstallationReportLayout(service.complaint_summary) ||
    service.service_type === "INSTALLATION"
  );
}

export default function ServiceForm({ service }) {
  const installationLayout = resolveFormReportLayout(service);
  const isNewReport = Boolean(service.isNewReport);
  const sparesIncompleteSnapshot = service.incomplete_spares_snapshot ?? null;
  /** After spares incomplete save: status limited to Completed or Pending for spares. */
  const hasSparesIncompleteOnFile =
    isNewReport && Boolean(sparesIncompleteSnapshot);
  const isReportLocked = service.status === "COMPLETED" && !isNewReport;
  const storedStatusNorm = String(service.status || "")
    .trim()
    .toUpperCase();
  const [completionChoice, setCompletionChoice] = useState(() => {
    if (isNewReport) {
      return "";
    }
    if (storedStatusNorm === "COMPLETED") return "COMPLETED";
    if (isSparesRelatedStatus(storedStatusNorm)) return STATUS_REQUIRES_SPARES;
    if (storedStatusNorm) return "NOT_COMPLETED";
    return "";
  });
  const [pendingReason, setPendingReason] = useState(() =>
    pendingStatusFromStored(service.status),
  );
  const [statusNote, setStatusNote] = useState("");
  const storedEngineerSign = isNewReport
    ? null
    : service.authorised_person_sign || service.authorized_person_sign;
  const storedCustomerSign = isNewReport ? null : service.customer_sign;
  const [restoredEngineerSign, setRestoredEngineerSign] = useState(null);
  const [restoredCustomerSign, setRestoredCustomerSign] = useState(null);
  const displayEngineerSign = storedEngineerSign || restoredEngineerSign;
  const displayCustomerSign = storedCustomerSign || restoredCustomerSign;

  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const skipNextAutoSaveRef = useRef(false);
  const draftStorageKey = `complete-service-draft-${service.service_id}`;
  const draftHydratedRef = useRef(false);
  const draftEngineerSignRef = useRef("");
  const draftCustomerSignRef = useRef("");
  const [draftEngineerSign, setDraftEngineerSign] = useState("");
  const [draftCustomerSign, setDraftCustomerSign] = useState("");
  const [draftSavedAt, setDraftSavedAt] = useState("");

  const [trainees, setTrainees] = useState([
    { id: 1, name: "", designation: "", contact: "" },
  ]);

  const addTrainee = () => {
    setTrainees([
      ...trainees,
      { id: Date.now(), name: "", designation: "", contact: "" },
    ]);
  };

  const removeTrainee = (id) => {
    setTrainees(trainees.filter((trainee) => trainee.id !== id));
  };

  const handleTraineeChange = (id, field, value) => {
    setTrainees(
      trainees.map((trainee) =>
        trainee.id === id ? { ...trainee, [field]: value } : trainee
      )
    );
  };

  const [formData, setFormData] = useState({
    service_id: service.service_id,
    serial_number: service.serial_number,
    status: isNewReport ? "SELECT" : service.status || "PENDING",
    completion_remark: isNewReport ? "" : service.completion_remark || "",
    completed_date: isNewReport
      ? dayjs().format("YYYY-MM-DD")
      : service.completed_date || dayjs().format("YYYY-MM-DD"),
    checklist: isNewReport ? [] : parseChecklistCsv(service.checklist),
    nature_of_complaint: isNewReport
      ? ""
      : service.nature_of_complaint || service.nature_of_complaints || "",
    observation: isNewReport ? "" : service.observation || "",
    action_taken: isNewReport ? "" : service.action_taken || "",
    service_rating: isNewReport ? "" : service.service_rating || "",
    customer_feedback: isNewReport ? "" : service.customer_feedback || "",
    authorized_person_name: isNewReport
      ? ""
      : service.authorized_person_name || "",
    authorized_person_designation: isNewReport
      ? ""
      : service.authorized_person_designation || "",
    authorized_person_mobile: isNewReport
      ? ""
      : service.authorized_person_mobile || "",
    customer_name: isNewReport ? "" : service.customer_name || "",
    customer_designation: isNewReport ? "" : service.customer_designation || "",
    customer_mobile: isNewReport ? "" : service.customer_mobile || "",
    engineers_remark: isNewReport ? "" : service.engineers_remark || "",
    defects_found: isNewReport ? "" : service.defects_found || "",
    // Location fields
    latitude: "",
    longitude: "",
    location_address: "",
  });

  const [spareParts, setSpareParts] = useState(
    isNewReport
      ? [{ replaced: "", tobereplaced: "" }]
      : service.spare_replaced && service.spare_to_be_replaced
        ? service.spare_replaced.split(",").map((replaced, index) => ({
            replaced,
            tobereplaced: service.spare_to_be_replaced.split(",")[index] || "",
          }))
        : [{ replaced: "", tobereplaced: "" }]
  );

  const [files, setFiles] = useState({});
  const [isLocationLoading, setIsLocationLoading] = useState(false);

  const engineerSignaturePadRef = useRef(null);
  const customerSignaturePadRef = useRef(null);

  const engineerCanvasRef = useRef(null);
  const customerCanvasRef = useRef(null);

  const resizeCanvas = (canvas) => {
    if (!canvas) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    canvas.getContext("2d").scale(ratio, ratio);
  };

  useEffect(() => {
    const handleEngineerStroke = () => {
      const pad = engineerSignaturePadRef.current;
      if (!pad || pad.isEmpty()) return;
      const dataUrl = pad.toDataURL();
      draftEngineerSignRef.current = dataUrl;
      setDraftEngineerSign(dataUrl);
    };
    const handleCustomerStroke = () => {
      const pad = customerSignaturePadRef.current;
      if (!pad || pad.isEmpty()) return;
      const dataUrl = pad.toDataURL();
      draftCustomerSignRef.current = dataUrl;
      setDraftCustomerSign(dataUrl);
    };

    if (engineerCanvasRef.current) {
      resizeCanvas(engineerCanvasRef.current);
      const pad = new SignaturePad(engineerCanvasRef.current);
      engineerSignaturePadRef.current = pad;
      pad.addEventListener("endStroke", handleEngineerStroke);
      if (!restoredEngineerSign && draftEngineerSignRef.current) {
        pad.fromDataURL(draftEngineerSignRef.current).catch(() => {});
      }
    } else {
      engineerSignaturePadRef.current = null;
    }
    if (customerCanvasRef.current) {
      resizeCanvas(customerCanvasRef.current);
      const pad = new SignaturePad(customerCanvasRef.current);
      customerSignaturePadRef.current = pad;
      pad.addEventListener("endStroke", handleCustomerStroke);
      if (!restoredCustomerSign && draftCustomerSignRef.current) {
        pad.fromDataURL(draftCustomerSignRef.current).catch(() => {});
      }
    } else {
      customerSignaturePadRef.current = null;
    }

    return () => {
      if (engineerSignaturePadRef.current) {
        engineerSignaturePadRef.current.removeEventListener(
          "endStroke",
          handleEngineerStroke,
        );
        engineerSignaturePadRef.current.off();
      }
      if (customerSignaturePadRef.current) {
        customerSignaturePadRef.current.removeEventListener(
          "endStroke",
          handleCustomerStroke,
        );
        customerSignaturePadRef.current.off();
      }
    };
  }, [completionChoice, restoredEngineerSign, restoredCustomerSign]);

  // Restore real-time draft on load (per service_id)
  useEffect(() => {
    if (isReportLocked) {
      draftHydratedRef.current = true;
      return;
    }
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const allowedChoices = hasSparesIncompleteOnFile
            ? new Set(["COMPLETED", CHOICE_PENDING_FOR_SPARES])
            : new Set(["COMPLETED", "NOT_COMPLETED", STATUS_REQUIRES_SPARES]);
          if (
            parsed.completionChoice &&
            allowedChoices.has(parsed.completionChoice)
          ) {
            setCompletionChoice(parsed.completionChoice);
          }
          if (typeof parsed.pendingReason === "string") {
            setPendingReason(parsed.pendingReason);
          }
          if (typeof parsed.statusNote === "string") {
            setStatusNote(parsed.statusNote);
          }
          if (parsed.formData && typeof parsed.formData === "object") {
            setFormData((prev) => ({
              ...prev,
              ...parsed.formData,
              service_id: service.service_id,
              serial_number: service.serial_number,
            }));
          }
          if (Array.isArray(parsed.trainees) && parsed.trainees.length > 0) {
            setTrainees(parsed.trainees);
          }
          if (
            Array.isArray(parsed.spareParts) &&
            parsed.spareParts.length > 0
          ) {
            setSpareParts(parsed.spareParts);
          }
          if (typeof parsed.restoredEngineerSign === "string") {
            setRestoredEngineerSign(parsed.restoredEngineerSign || null);
          }
          if (typeof parsed.restoredCustomerSign === "string") {
            setRestoredCustomerSign(parsed.restoredCustomerSign || null);
          }
          if (
            typeof parsed.draftEngineerSign === "string" &&
            parsed.draftEngineerSign
          ) {
            draftEngineerSignRef.current = parsed.draftEngineerSign;
            setDraftEngineerSign(parsed.draftEngineerSign);
            if (engineerSignaturePadRef.current) {
              engineerSignaturePadRef.current
                .fromDataURL(parsed.draftEngineerSign)
                .catch(() => {});
            }
          }
          if (
            typeof parsed.draftCustomerSign === "string" &&
            parsed.draftCustomerSign
          ) {
            draftCustomerSignRef.current = parsed.draftCustomerSign;
            setDraftCustomerSign(parsed.draftCustomerSign);
            if (customerSignaturePadRef.current) {
              customerSignaturePadRef.current
                .fromDataURL(parsed.draftCustomerSign)
                .catch(() => {});
            }
          }
          if (parsed.savedAt) {
            setDraftSavedAt(dayjs(parsed.savedAt).format("HH:mm:ss"));
          }
        }
      }
    } catch {
      /* ignore corrupted draft or blocked storage */
    } finally {
      draftHydratedRef.current = true;
    }
  }, [
    draftStorageKey,
    hasSparesIncompleteOnFile,
    isReportLocked,
    service.serial_number,
    service.service_id,
  ]);

  // Save draft automatically in real time as fields change
  useEffect(() => {
    if (!draftHydratedRef.current || isReportLocked || submitted) return;
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      try {
        const now = new Date().toISOString();
        window.localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            completionChoice,
            pendingReason,
            statusNote,
            formData,
            trainees,
            spareParts,
            restoredEngineerSign,
            restoredCustomerSign,
            draftEngineerSign,
            draftCustomerSign,
            savedAt: now,
          }),
        );
        setDraftSavedAt(dayjs(now).format("HH:mm:ss"));
      } catch {
        /* ignore quota / privacy mode errors */
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [
    draftStorageKey,
    isReportLocked,
    submitted,
    completionChoice,
    pendingReason,
    statusNote,
    formData,
    trainees,
    spareParts,
    restoredEngineerSign,
    restoredCustomerSign,
    draftEngineerSign,
    draftCustomerSign,
  ]);

  const clearSavedDraft = () => {
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      /* ignore */
    }
    setDraftSavedAt("");
  };

  const applyRequiresSparesSavedData = (
    pendingStatus = "REQUIRES THE SPARES",
  ) => {
    setFormData((prev) =>
      sparesIncompleteSnapshot
        ? formFieldsFromSparesSnapshot(sparesIncompleteSnapshot, {
            ...prev,
            status: pendingStatus,
          })
        : { ...prev, status: pendingStatus },
    );
    if (!sparesIncompleteSnapshot) return;
    setStatusNote(String(sparesIncompleteSnapshot.status_note ?? "").trim());
    setTrainees(
      parseTraineesFromIncompleteJson(sparesIncompleteSnapshot.trainees_json),
    );
    setSpareParts(sparePartsFromIncompleteSnapshot(sparesIncompleteSnapshot));
    setRestoredEngineerSign(
      sparesIncompleteSnapshot.authorized_person_sign || null,
    );
    setRestoredCustomerSign(sparesIncompleteSnapshot.customer_sign || null);
  };

  const resetFormForFreshCompleted = () => {
    setFormData({
      ...emptyNewReportFormFields(service),
      status: "COMPLETED",
      completed_date: dayjs().format("YYYY-MM-DD"),
    });
    setStatusNote("");
    setTrainees([{ id: 1, name: "", designation: "", contact: "" }]);
    setSpareParts([{ replaced: "", tobereplaced: "" }]);
    setFiles({});
    setRestoredEngineerSign(null);
    setRestoredCustomerSign(null);
    draftEngineerSignRef.current = "";
    draftCustomerSignRef.current = "";
    setDraftEngineerSign("");
    setDraftCustomerSign("");
    clearSignature("engineer");
    clearSignature("customer");
  };

  const handleCompletionChoiceChange = (e) => {
    const choice = e.target.value;
    setCompletionChoice(choice);
    if (choice === "COMPLETED") {
      resetFormForFreshCompleted();
    } else if (choice === "NOT_COMPLETED") {
      setFormData((prev) => ({
        ...prev,
        status: pendingReason,
      }));
    } else if (choice === STATUS_REQUIRES_SPARES) {
      applyRequiresSparesSavedData("REQUIRES THE SPARES");
    } else if (choice === CHOICE_PENDING_FOR_SPARES) {
      setPendingReason("PENDING FOR SPARES");
      applyRequiresSparesSavedData("PENDING FOR SPARES");
    } else {
      setFormData((prev) => ({
        ...prev,
        status: "SELECT",
      }));
    }
  };

  const handlePendingReasonChange = (e) => {
    const reason = e.target.value;
    setPendingReason(reason);
    setFormData((prev) => ({
      ...prev,
      status: reason,
    }));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleChecklistChange = (e) => {
    const { name, checked } = e.target;
    const item = name.replace("checklist_", "");
    const current = parseChecklistCsv(formData.checklist);
    const newChecklist = checked
      ? [...current, item]
      : current.filter((i) => i !== item);
    setFormData((prevData) => ({
      ...prevData,
      checklist: newChecklist,
    }));
  };

  const handleSparePartChange = (index, e) => {
    const { name, value } = e.target;
    const newSpareParts = [...spareParts];
    newSpareParts[index][name] = value;
    setSpareParts(newSpareParts);
  };

  const addSparePartRow = () => {
    if (spareParts.length < 5) {
      setSpareParts([...spareParts, { replaced: "", tobereplaced: "" }]);
    }
  };

  const clearSignature = (type) => {
    if (type === "engineer") {
      if (engineerSignaturePadRef.current)
        engineerSignaturePadRef.current.clear();
      draftEngineerSignRef.current = "";
      setDraftEngineerSign("");
    }
    if (type === "customer") {
      if (customerSignaturePadRef.current)
        customerSignaturePadRef.current.clear();
      draftCustomerSignRef.current = "";
      setDraftCustomerSign("");
    }
  };

  // Location fetching functions
  const getCurrentLocation = async () => {
    setIsLocationLoading(true);
    
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by this browser.");
      setIsLocationLoading(false);
      return;
    }

    // Check if permission is already denied before calling getCurrentPosition
    if (navigator.permissions) {
      try {
        const permissionStatus = await navigator.permissions.query({ name: "geolocation" });
        if (permissionStatus.state === "denied") {
          toast.error(
            "Location permission is blocked. Please enable it in your browser/site settings and try again.",
            { duration: 5000 }
          );
          setIsLocationLoading(false);
          return;
        }
      } catch {
        // permissions API not available — continue normally
      }
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        
        try {
          // Get reverse geocoding to get address
          const response = await fetch(
            `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`
          );
          const data = await response.json();
          
          const address = `${data.locality || ''} ${data.city || ''} ${data.principalSubdivision || ''} ${data.countryName || ''}`.trim();
          
          setFormData(prev => ({
            ...prev,
            latitude: latitude.toString(),
            longitude: longitude.toString(),
            location_address: address || `${latitude}, ${longitude}`
          }));
          
          console.log("📍 Location fetched:", { latitude, longitude, address });
        } catch (error) {
          console.error("❌ Error getting address:", error);
          setFormData(prev => ({
            ...prev,
            latitude: latitude.toString(),
            longitude: longitude.toString(),
            location_address: `${latitude}, ${longitude}`
          }));
        }
        
        setIsLocationLoading(false);
      },
      (error) => {
        console.error("❌ Error getting location:", error);
        let errorMessage = "Unable to retrieve your location.";
        
        switch (error.code) {
          case error.PERMISSION_DENIED:
            errorMessage = "Location access denied by user.";
            break;
          case error.POSITION_UNAVAILABLE:
            errorMessage = "Location information is unavailable.";
            break;
          case error.TIMEOUT:
            errorMessage = "Location request timed out.";
            break;
        }
        
        alert(errorMessage);
        setIsLocationLoading(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  };

  const clearLocation = () => {
    setFormData(prev => ({
      ...prev,
      latitude: "",
      longitude: "",
      location_address: ""
    }));
  };

  const handleFileChange = (e) => {
    const { name, files: selectedFiles } = e.target;
    const fileArray = Array.from(selectedFiles).map((file) => ({
      file,
      preview: URL.createObjectURL(file),
    }));

    setFiles((prevFiles) => ({
      ...prevFiles,
      [name]: fileArray,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!completionChoice) {
      toast.error("Please select a status");
      return;
    }
    if (completionChoice === "NOT_COMPLETED" && !pendingReason) {
      toast.error("Please select a pending reason");
      return;
    }
    if (
      needsStatusNoteForChoice(completionChoice) &&
      !String(statusNote).trim()
    ) {
      toast.error("Please enter a note for this status");
      return;
    }
    if (parseChecklistCsv(formData.checklist).length < 1) {
      toast.error("Please tick at least one spares item");
      return;
    }

    setIsLoading(true);

    const data = new FormData();
    const isCompletedSubmit = completionChoice === "COMPLETED";
    const reportServiceDate = isCompletedSubmit
      ? formData.completed_date || dayjs().format("YYYY-MM-DD")
      : dayjs().format("YYYY-MM-DD");
    const submitStatus = isCompletedSubmit
      ? "COMPLETED"
      : completionChoice === "NOT_COMPLETED"
        ? pendingReason
        : completionChoice === STATUS_REQUIRES_SPARES
          ? "REQUIRES THE SPARES"
          : completionChoice === CHOICE_PENDING_FOR_SPARES
            ? "PENDING FOR SPARES"
            : formData.status;

    data.append("service_id", formData.service_id);
    data.append("serial_number", formData.serial_number);
    data.append("status", submitStatus);
    data.append("service_type", service.service_type || "");
    data.append("installation_layout", installationLayout ? "true" : "false");
    data.append("service_date", reportServiceDate);
    data.append("checklist", parseChecklistCsv(formData.checklist).join(","));

    data.append("spare_replaced", spareParts.map((p) => p.replaced).join(","));
    data.append(
      "spare_to_be_replaced",
      spareParts.map((p) => p.tobereplaced).join(",")
    );

    if (installationLayout) {
      data.append("trainees", JSON.stringify(trainees));
      data.append("defects_on_inspection", formData.defects_found || "");
      data.append("engineer_remarks", formData.engineers_remark || "");
      data.append("engineer_notes", formData.engineers_remark || "");
    }

    // ✅ Service details (always included)
    data.append("nature_of_complaint", formData.nature_of_complaint || "");
    data.append("observation", formData.observation || "");
    data.append("action_taken", formData.action_taken || "");
    data.append("service_rating", formData.service_rating || "");
    data.append("customer_feedback", formData.customer_feedback || "");

    // ✅ Location data (always included)
    data.append("latitude", formData.latitude || "");
    data.append("longitude", formData.longitude || "");
    data.append("location_address", formData.location_address || "");

    // ✅ File uploads
    Object.keys(files).forEach((key) => {
      files[key].forEach((item) => {
        data.append(key, item.file);
      });
    });

    if (isCompletedSubmit) {
      data.append("completion_remark", formData.completion_remark || "");
      data.append("completed_date", formData.completed_date || "");
    } else {
      data.append("status_note", statusNote.trim());
    }

    data.append(
      "authorized_person_name",
      formData.authorized_person_name || "",
    );
    data.append(
      "authorized_person_designation",
      formData.authorized_person_designation || "",
    );
    data.append(
      "authorized_person_mobile",
      formData.authorized_person_mobile || "",
    );
    data.append("customer_name", formData.customer_name || "");
    data.append("customer_designation", formData.customer_designation || "");
    data.append("customer_mobile", formData.customer_mobile || "");

    if (restoredEngineerSign) {
      data.append("authorized_person_sign_existing", restoredEngineerSign);
    } else if (
      engineerSignaturePadRef.current &&
      !engineerSignaturePadRef.current.isEmpty()
    ) {
      data.append(
        "authorized_person_sign",
        engineerSignaturePadRef.current.toDataURL(),
      );
    }
    if (restoredCustomerSign) {
      data.append("customer_sign_existing", restoredCustomerSign);
    } else if (
      customerSignaturePadRef.current &&
      !customerSignaturePadRef.current.isEmpty()
    ) {
      data.append("customer_sign", customerSignaturePadRef.current.toDataURL());
    }

    // Build PDF while the Save click is still “active” (avoids blocked downloads after long API calls).
    let completedReportPdf = null;
    let completedReportFilename = null;
    {
      try {
        let engineerSignatureData = null;
        let customerSignatureData = null;
        if (
          !restoredEngineerSign &&
          engineerSignaturePadRef.current &&
          !engineerSignaturePadRef.current.isEmpty()
        ) {
          engineerSignatureData = engineerSignaturePadRef.current.toDataURL();
        }
        if (
          !restoredCustomerSign &&
          customerSignaturePadRef.current &&
          !customerSignaturePadRef.current.isEmpty()
        ) {
          customerSignatureData = customerSignaturePadRef.current.toDataURL();
        }

        const pdfData = {
          service_id: formData.service_id,
          serial_number: formData.serial_number,
          status: submitStatus,
          complaint_date: reportServiceDate,
          complaint_number: service.complaint_number,
          service_type: service.service_type,
          reg_date: service.reg_date,
          completed_date: isCompletedSubmit
            ? formData.completed_date
            : reportServiceDate,
          checklist: parseChecklistCsv(formData.checklist).join(","),
          nature_of_complaints: formData.nature_of_complaint,
          observation: formData.observation,
          action_taken: formData.action_taken,
          complaint_summary:
            service.complaint_summary || formData.complaint_summary,
          completion_remark: formData.completion_remark,
          replaced: spareParts.map((p) => p.replaced).join(","),
          to_be_replaced: spareParts.map((p) => p.tobereplaced).join(","),
          service_rate: formData.service_rating,
          feedback: formData.customer_feedback,
          authorised_person_name: formData.authorized_person_name,
          authorised_person_designation: formData.authorized_person_designation,
          authorised_person_mobile: formData.authorized_person_mobile,
          customer_name: formData.customer_name,
          customer_designation: formData.customer_designation,
          customer_mobile: formData.customer_mobile,
          authorised_person_sign_data: engineerSignatureData,
          customer_sign_data: customerSignatureData,
          authorised_person_sign: restoredEngineerSign || "",
          customer_sign: restoredCustomerSign || "",
        };

        const productData = {
          product_name: service.product?.product_name,
          model: service.product?.model,
          customer_name: service.product?.customer_name,
          email: service.product?.email,
          contact: service.product?.contact,
          customer_address: service.product?.customer_address,
          installed_address: service.product?.installed_address,
          installation_date: service.product?.installation_date,
          invoice_number: service.product?.invoice_number,
          invoice_date: service.product?.invoice_date,
          contact_person:
            service.product?.contact_person ||
            service.product?.site_person ||
            "",
          site_person: service.product?.site_person || "",
        };

        const pdfInstallationLayout = isInstallationReportLayout(
          service.complaint_summary || formData.complaint_summary,
        );
        let installData = null;
        if (pdfInstallationLayout) {
          installData = {
            installation_date: reportServiceDate,
            defects_on_inspection: formData.defects_found,
            engineer_remarks: formData.engineers_remark,
            service_rating: formData.service_rating,
            customer_feedback: formData.customer_feedback,
          };
        } else if (installationLayout) {
          installData = {
            defects_on_inspection: formData.defects_found,
            engineer_remarks: formData.engineers_remark,
          };
        }

        completedReportPdf = await generateServiceReportPDF(
          pdfData,
          productData,
          installData,
          trainees,
          { isInstallationLayout: pdfInstallationLayout },
        );
        completedReportFilename = pdfInstallationLayout
          ? `Installation_Report_${formData.service_id}_${dayjs().format("YYYY-MM-DD")}.pdf`
          : `Service_Report_${formData.service_id}_${dayjs().format("YYYY-MM-DD")}.pdf`;
      } catch (pdfPrepError) {
        console.error("❌ PDF prepare error:", pdfPrepError);
        toast.error(
          pdfPrepError?.message
            ? `Report PDF failed: ${pdfPrepError.message}`
            : "Report PDF could not be generated.",
        );
      }

      if (completedReportPdf && completedReportFilename) {
        downloadPDF(completedReportPdf, completedReportFilename);
      }
    }

    try {
      const response = await fetch(
        `/api/complete-service/${service.service_id}/action`,
        {
          method: "POST",
          body: data,
        }
      );

      if (!response.ok) {
        const raw = await response.text();
        let errMsg = `Could not save (HTTP ${response.status}).`;
        try {
          const errData = JSON.parse(raw);
          if (errData?.message) errMsg = errData.message;
        } catch (_) {
          if (response.status === 413) {
            errMsg =
              "Upload too large. Use fewer/smaller photos or ask IT to raise nginx client_max_body_size.";
          } else if (raw && raw.length < 300 && !raw.trim().startsWith("<")) {
            errMsg = raw.trim();
          }
        }
        throw new Error(errMsg);
      }
      
      clearSavedDraft();

      if (completedReportPdf && completedReportFilename) {
        toast.success("Service saved. Report PDF downloaded.");
        await new Promise((resolve) => setTimeout(resolve, 1500));
      } else {
        toast.error(
          "Service saved, but the report PDF could not be generated. Open the report from Service Reports to download.",
        );
        await new Promise((resolve) => setTimeout(resolve, 800));
      }

      setSubmitted(true);
      router.push("/user-dashboard/view_service_reports");
    } catch (error) {
      console.error("❌ Submission error:", error);
      const msg =
        error?.message || "Failed to save service record. Please try again.";
      if (completedReportPdf && completedReportFilename) {
        alert(
          `${msg}\n\nThe report PDF was already downloaded to your device.`,
        );
      } else {
        alert(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const FileUploader = ({ label, name, multiple, required, accept }) => (
    <div className="border-2 border-dashed border-gray-300 p-3 sm:p-4 rounded-lg hover:border-blue-400 transition">
      <label className="block font-medium mb-2">{label}</label>
      <input
        type="file"
        name={name}
        multiple={multiple}
        required={required}
        accept={accept || "image/*"}
        onChange={handleFileChange}
        className="block w-full text-sm text-gray-600 
         file:mr-4 file:py-2 file:px-4
         file:rounded-full file:border-0
         file:text-sm file:font-semibold
         file:bg-blue-50 file:text-blue-700
         hover:file:bg-blue-100"
      />
      {files[name] && files[name].length > 0 && (
        <div className="mt-4 flex flex-wrap gap-4">
          {files[name].map((item, idx) => (
            <div
              key={idx}
              className="w-24 h-24 border border-gray-300 rounded overflow-hidden"
            >
              <img
                src={item.preview}
                alt={`Preview ${idx}`}
                className="object-cover w-full h-full"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );

  useEffect(() => {
    return () => {
      Object.values(files)
        .flat()
        .forEach((item) => {
          if (item.preview) {
            URL.revokeObjectURL(item.preview);
          }
        });
    };
  }, [files]);

  return (
    <div className="bg-transparent sm:bg-gray-100 sm:p-4 flex items-center justify-center">
      <div className="bg-white border-0 sm:border sm:border-gray-200 sm:shadow-xl sm:rounded-lg w-full max-w-4xl p-2 sm:p-4">
        <form
          onSubmit={handleSubmit}
          encType="multipart/form-data"
          className="space-y-3 sm:space-y-4"
        >
          <input type="hidden" name="service_id" value={service.service_id} />

          {!isReportLocked && draftSavedAt ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-1.5 text-xs text-green-800">
              <span>Auto-saved draft ({draftSavedAt})</span>
              <button
                type="button"
                onClick={() => {
                  skipNextAutoSaveRef.current = true;
                  clearSavedDraft();
                  setCompletionChoice("");
                  resetFormForFreshCompleted();
                  setFormData((prev) => ({ ...prev, status: "SELECT" }));
                }}
                className="font-medium text-green-900 underline hover:text-green-700"
              >
                Clear draft
              </button>
            </div>
          ) : null}
          
          {/* Status: Completed / Not Completed */}
          <div className="p-3 sm:p-4 border rounded-md bg-gray-50 space-y-3">
            <div>
              <label className="block mb-1 font-medium text-sm">Status</label>
              <select
                name="completion_choice"
                className="border p-2 w-full rounded text-sm"
                value={completionChoice}
                onChange={handleCompletionChoiceChange}
                required
                disabled={isReportLocked}
              >
                <option value="">Select</option>
                {hasSparesIncompleteOnFile ? (
                  <>
                    <option value="COMPLETED">Completed</option>
                    <option value={CHOICE_PENDING_FOR_SPARES}>
                      Pending for spares
                    </option>
                  </>
                ) : (
                  <>
                    <option value="COMPLETED">Completed</option>
                    <option value="NOT_COMPLETED">Not Completed</option>
                    <option value={STATUS_REQUIRES_SPARES}>
                      Requires the spares
                    </option>
                  </>
                )}
              </select>
            </div>
            {hasSparesIncompleteOnFile ? (
              <p className="text-xs text-gray-600">
                Spares are already on file. Update pending for spares or complete
                the service.
              </p>
            ) : null}
            {completionChoice === STATUS_REQUIRES_SPARES ? (
              <p className="text-xs text-gray-600">
                Saved as incomplete; service record stays open until spares are
                arranged.
              </p>
            ) : null}
            {completionChoice === "NOT_COMPLETED" && (
              <div>
                <label className="block mb-1 font-medium text-sm">
                  Pending reason
                </label>
                <select
                  name="pending_reason"
                  className="border p-2 w-full rounded text-sm"
                  value={pendingReason}
                  onChange={handlePendingReasonChange}
                  required
                  disabled={isReportLocked}
                >
                  {PENDING_REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-gray-600">
                  Service record status will remain pending and be saved to the
                  incomplete report log.
                </p>
              </div>
            )}
            {needsStatusNoteForChoice(completionChoice) ? (
              <div>
                <label
                  htmlFor="status_note"
                  className="block mb-1 font-medium text-sm"
                >
                  Note
                </label>
                <textarea
                  id="status_note"
                  name="status_note"
                  rows={3}
                  required
                  className="border p-2 w-full rounded text-sm"
                  placeholder="Add details for this status…"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  disabled={isReportLocked}
                />
              </div>
            ) : null}
          </div>

          {/* Location Section */}
          {installationLayout ? (
            <>
              <div className="p-3 sm:p-4 border rounded-md bg-blue-50">
              <h3 className="text-lg font-semibold mb-3 text-sm">📍 SERVICE LOCATION</h3>
              <div className="space-y-3">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={getCurrentLocation}
                    disabled={isLocationLoading}
                    className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-400 text-sm font-medium transition-colors"
                  >
                    {isLocationLoading ? "Getting Location..." : "📍 Get Current Location"}
                  </button>
                  <button
                    type="button"
                    onClick={clearLocation}
                    className="px-4 py-2 bg-gray-500 text-white rounded-md hover:bg-gray-600 text-sm font-medium transition-colors"
                  >
                    Clear Location
                  </button>
                </div>
                
                {formData.location_address && (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Address:
                      </label>
                      <div className="p-2 bg-white border rounded text-sm text-gray-600">
                        {formData.location_address}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Latitude:
                        </label>
                        <input
                          type="text"
                          value={formData.latitude}
                          onChange={handleChange}
                          name="latitude"
                          className="w-full p-2 border border-gray-300 rounded text-sm"
                          placeholder="Latitude"
                          readOnly
                        />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                          Longitude:
                        </label>
                        <input
                          type="text"
                          value={formData.longitude}
                          onChange={handleChange}
                          name="longitude"
                          className="w-full p-2 border border-gray-300 rounded text-sm"
                          placeholder="Longitude"
                          readOnly
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
              </div>
            </>
            ) : null}
          
          {completionChoice === "COMPLETED" ? (
            <>
              <div>
                <label className="block mb-1 font-medium text-sm">
                  Completion Remark
                </label>
                <textarea
                  name="completion_remark"
                  rows="4"
                  className="border p-2 w-full rounded text-sm"
                  value={formData.completion_remark}
                  onChange={handleChange}
                  required
                ></textarea>
              </div>

              <div>
                <label className="block mb-1 font-medium text-sm">
                  Completed Date
                </label>
                <input
                  type="date"
                  name="completed_date"
                  className="border p-2 w-full rounded text-sm"
                  value={formData.completed_date}
                  onChange={handleChange}
                  required
                />
              </div>
              <FileUploader
                label="Pre-Completion Images"
                name="pre_completion_images"
                multiple
                required={!files["pre_completion_images"]?.length}
              />
              <FileUploader
                label="After Completion Images"
                name="after_completion_images"
                multiple
                required={!files["after_completion_images"]?.length}
              />
            </>
          ) : null}
          {isIncompleteCompletionChoice(completionChoice) ? (
            <FileUploader
              label="Upload Service Images"
              name="completion_images"
              multiple
            />
          ) : null}
          <div className="mb-4 sm:mb-6 p-3 sm:p-4 border rounded-md bg-gray-50">
            <h3 className="text-base font-bold text-gray-900 mb-3 uppercase tracking-wide">
              {SERVICE_SPARES_SECTION_LABEL}
            </h3>
            {parseChecklistCsv(formData.checklist).length > 0 ? (
              <ul className="mb-4 space-y-2 rounded-md border border-gray-200 bg-white p-3 text-sm text-gray-800">
                {parseChecklistCsv(formData.checklist).map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span
                      className="mt-0.5 shrink-0 text-green-700 font-semibold"
                      aria-hidden
                    >
                      ✓
                    </span>
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-3 text-sm text-gray-500">
                Select at least one item below.
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
              {SERVICE_SPARES_ITEMS.map((item) => (
                <label
                  key={item}
                  className="flex items-start gap-2 text-sm text-gray-700 leading-snug"
                >
                  <input
                    type="checkbox"
                    name={`checklist_${item}`}
                    checked={isChecklistItemSelected(formData.checklist, item)}
                    onChange={handleChecklistChange}
                    disabled={isReportLocked}
                    className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="mb-4 sm:mb-6 p-3 sm:p-4 border rounded-md bg-gray-50">
            <h3 className="text-lg font-semibold mb-3 text-sm">
              {installationLayout
                ? "SERVICE RENDERED: INSTALLATION"
                : "SERVICE RENDERED"}
            </h3>
            <div className="space-y-4">
              <FormInput
                label="Nature of Complaint"
                name="nature_of_complaint"
                value={formData.nature_of_complaint}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              <FormInput
                label="Observation"
                name="observation"
                value={formData.observation}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              <FormInput
                label="Action Taken"
                name="action_taken"
                value={formData.action_taken}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              {installationLayout ? (
                <FormInput
                  label="Engineer's Note"
                  name="engineers_remark"
                  type="textarea"
                  rows={3}
                  value={formData.engineers_remark}
                  onChange={handleChange}
                  readOnly={isReportLocked}
                  required
                />
              ) : null}
            </div>
          </div>
          {installationLayout ? (
            <div className="mb-6 p-3 sm:p-4 border rounded-md bg-gray-50">
              <h3 className="font-semibold mb-3 text-sm">
                INSTALLATION AND DEMONSTRATION
              </h3>
              <div className="mb-4">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Defects Found on Inspection
                </label>
                <textarea
                  name="defects_found"
                  value={formData.defects_found || ""}
                  onChange={handleChange}
                  placeholder="Enter defects observed during inspection"
                  className="w-full rounded-lg border border-gray-300 bg-white p-2 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  rows={3}
                  readOnly={isReportLocked}
                />
              </div>
              <div
                id="traineesTable"
                className="space-y-3 md:space-y-0 md:overflow-hidden md:rounded-lg md:border md:border-gray-200 md:bg-white md:shadow-sm"
              >
                <div className="hidden md:grid md:grid-cols-[60px_1fr_1fr_1fr_48px] md:gap-3 md:border-b-2 md:border-gray-300 md:bg-gray-200 md:px-3 md:py-2.5 md:text-xs md:font-semibold md:uppercase md:text-gray-700">
                  <span>S. No.</span>
                  <span>Name of Trainees</span>
                  <span>Designation</span>
                  <span>Contact No.</span>
                  <span />
                </div>
                {trainees.map((trainee, index) => (
                  <div
                    key={trainee.id}
                    className="rounded-lg border border-gray-200 bg-white p-3 shadow-sm md:grid md:grid-cols-[60px_1fr_1fr_1fr_48px] md:items-center md:gap-3 md:rounded-none md:border-x-0 md:border-t-0 md:border-b md:border-gray-200 md:shadow-none md:hover:bg-gray-50"
                  >
                    <div className="mb-2 flex items-center justify-between md:mb-0 md:justify-start">
                      <span className="text-sm font-semibold text-gray-800 md:font-normal md:text-gray-600">
                        <span className="md:hidden">Trainee </span>
                        {index + 1}
                      </span>
                      {trainees.length > 1 && !isReportLocked ? (
                        <button
                          type="button"
                          onClick={() => removeTrainee(trainee.id)}
                          className="md:hidden flex h-6 w-6 items-center justify-center rounded-full bg-red-500 font-bold text-white hover:bg-red-600"
                          aria-label="Remove trainee"
                        >
                          &times;
                        </button>
                      ) : null}
                    </div>
                    <div className="mb-2 md:mb-0">
                      <label className="mb-1 block text-xs font-medium uppercase text-gray-500 md:hidden">
                        Name of Trainees
                      </label>
                      <input
                        type="text"
                        value={trainee.name}
                        onChange={(e) =>
                          handleTraineeChange(
                            trainee.id,
                            "name",
                            e.target.value,
                          )
                        }
                        className="w-full rounded-md border border-gray-300 p-2 text-sm"
                        placeholder="Enter name"
                        readOnly={isReportLocked}
                      />
                    </div>
                    <div className="mb-2 md:mb-0">
                      <label className="mb-1 block text-xs font-medium uppercase text-gray-500 md:hidden">
                        Designation
                      </label>
                      <input
                        type="text"
                        value={trainee.designation}
                        onChange={(e) =>
                          handleTraineeChange(
                            trainee.id,
                            "designation",
                            e.target.value,
                          )
                        }
                        className="w-full rounded-md border border-gray-300 p-2 text-sm"
                        placeholder="Enter designation"
                        required
                        readOnly={isReportLocked}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium uppercase text-gray-500 md:hidden">
                        Contact No.
                      </label>
                      <input
                        type="text"
                        value={trainee.contact}
                        onChange={(e) =>
                          handleTraineeChange(
                            trainee.id,
                            "contact",
                            e.target.value,
                          )
                        }
                        className="w-full rounded-md border border-gray-300 p-2 text-sm"
                        placeholder="Enter contact number"
                        required
                        readOnly={isReportLocked}
                      />
                    </div>
                    <div className="hidden md:flex md:justify-center">
                      {trainees.length > 1 && !isReportLocked ? (
                        <button
                          type="button"
                          onClick={() => removeTrainee(trainee.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-red-500 font-bold text-white hover:bg-red-600"
                          aria-label="Remove trainee"
                        >
                          &times;
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
              {!isReportLocked ? (
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={addTrainee}
                    className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 rounded-lg text-sm"
                  >
                    Add Trainee ➕
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mb-4 sm:mb-6 p-3 sm:p-4 border rounded-md bg-gray-50">
              <div className="md:hidden">
                {spareParts.map((part, index) => (
                  <div
                    key={index}
                    className="mb-3 p-3 border rounded-lg shadow-sm bg-white"
                  >
                    <p className="text-sm font-semibold text-gray-900 mb-2">
                      S. No. {index + 1}
                    </p>
                    <label className="block text-xs font-medium text-gray-500 mb-1">
                      REPLACED
                    </label>
                    <input
                      type="text"
                      name="replaced"
                      value={part.replaced}
                      onChange={(e) => handleSparePartChange(index, e)}
                      readOnly={isReportLocked}
                      className="w-full p-2 border border-gray-300 rounded-md text-sm mb-2"
                    />
                    <label className="block text-xs font-medium text-gray-500 mb-1">
                      TO BE REPLACED
                    </label>
                    <input
                      type="text"
                      name="tobereplaced"
                      value={part.tobereplaced}
                      onChange={(e) => handleSparePartChange(index, e)}
                      readOnly={isReportLocked}
                      className="w-full p-2 border border-gray-300 rounded-md text-sm"
                    />
                  </div>
                ))}
              </div>
              {!isReportLocked ? (
                <div className="hidden md:block overflow-x-auto">
                  <table className="min-w-full divide-y divide-gray-300">
                    <thead className="bg-gray-200">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          S. No.
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          REPLACED
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                          TO BE REPLACED
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-200">
                      {spareParts.map((part, index) => (
                        <tr key={index}>
                          <td className="px-6 py-4 text-sm">{index + 1}</td>
                          <td className="px-6 py-4">
                            <input
                              type="text"
                              name="replaced"
                              value={part.replaced}
                              onChange={(e) => handleSparePartChange(index, e)}
                              className="w-full p-2 border-gray-300 rounded-md text-sm"
                            />
                          </td>
                          <td className="px-6 py-4">
                            <input
                              type="text"
                              name="tobereplaced"
                              value={part.tobereplaced}
                              onChange={(e) => handleSparePartChange(index, e)}
                              className="w-full p-2 border-gray-300 rounded-md text-sm"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {!isReportLocked ? (
                <button
                  type="button"
                  onClick={addSparePartRow}
                  disabled={spareParts.length >= 5}
                  className="mt-4 px-4 py-2 bg-blue-600 text-white font-medium rounded-md text-sm disabled:bg-gray-400"
                >
                  Add Row
                </button>
              ) : null}
            </div>
          )}
          <div className="mt-6">
            <label className="block text-sm font-medium text-gray-700">
              <strong>Please Rate the service:</strong>
            </label>
            <div className="mt-2 flex flex-wrap gap-4">
              {[
                "extremelySatisfied",
                "satisfied",
                "dissatisfied",
                "annoyed",
              ].map((rating) => (
                <label
                  key={rating}
                  className="flex items-center text-sm text-gray-700 capitalize"
                >
                  <input
                    type="radio"
                    name="service_rating"
                    value={rating}
                    checked={formData.service_rating === rating}
                    onChange={handleChange}
                    disabled={isReportLocked}
                    className="mr-2 h-4 w-4 text-blue-600 focus:ring-blue-500"
                  />
                  {rating.replace(/([A-Z])/g, " $1").trim()}
                </label>
              ))}
            </div>
          </div>
          <FormInput
            label="Customer Feedback"
            name="customer_feedback"
            value={formData.customer_feedback}
            onChange={handleChange}
            readOnly={isReportLocked}
            required
            className="mt-4"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-10 mb-6">
            <div>
              <h3 className={signatureSectionTitleClass}>
                Authorized Person (Engineer)
              </h3>
              {displayEngineerSign && getSignatureImageSrc(displayEngineerSign) ? (
                <div className="mb-4">
                  <img
                    src={getSignatureImageSrc(displayEngineerSign)}
                    alt="Authorized Person Signature"
                    className="w-full max-h-52 object-contain border-2 border-gray-300 rounded-lg bg-white p-2"
                  />
                  {!storedEngineerSign && !isReportLocked ? (
                    <div className="mt-1 flex justify-end no-print">
                      <button
                        type="button"
                        onClick={() => setRestoredEngineerSign(null)}
                        className="text-sm text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div
                  className={`${signaturePadBoxClass} engineer-signature-placeholder`}
                >
                  <label className="block text-sm font-medium text-gray-800 mb-2">
                    Signature:
                  </label>
                  <div className={signatureCanvasWrapClass}>
                    <canvas
                      ref={engineerCanvasRef}
                      width="400"
                      height="200"
                      className={signatureCanvasClass}
                    />
                  </div>
                  <div className="mt-2 flex justify-end no-print">
                    <button
                      type="button"
                      onClick={() => clearSignature("engineer")}
                      className="text-sm text-blue-600 hover:text-blue-800 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
              <FormInput
                label="Name"
                name="authorized_person_name"
                value={formData.authorized_person_name}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              <FormInput
                label="Designation"
                name="authorized_person_designation"
                value={formData.authorized_person_designation}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              <FormInput
                label="Mobile"
                name="authorized_person_mobile"
                value={formData.authorized_person_mobile}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
            </div>

            <div>
              <h3 className={signatureSectionTitleClass}>Customer</h3>
              {displayCustomerSign && getSignatureImageSrc(displayCustomerSign) ? (
                <div className="mb-4">
                  <img
                    src={getSignatureImageSrc(displayCustomerSign)}
                    alt="Customer Signature"
                    className="w-full max-h-52 object-contain border-2 border-gray-300 rounded-lg bg-white p-2"
                  />
                  {!storedCustomerSign && !isReportLocked ? (
                    <div className="mt-1 flex justify-end no-print">
                      <button
                        type="button"
                        onClick={() => setRestoredCustomerSign(null)}
                        className="text-sm text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div
                  className={`${signaturePadBoxClass} customer-signature-placeholder`}
                >
                  <label className="block text-sm font-medium text-gray-800 mb-2">
                    Signature:
                  </label>
                  <div className={signatureCanvasWrapClass}>
                    <canvas
                      ref={customerCanvasRef}
                      width="400"
                      height="200"
                      className={signatureCanvasClass}
                    />
                  </div>
                  <div className="mt-2 flex justify-end no-print">
                    <button
                      type="button"
                      onClick={() => clearSignature("customer")}
                      className="text-sm text-blue-600 hover:text-blue-800 hover:underline"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}
              <FormInput
                label="Name"
                name="customer_name"
                value={formData.customer_name}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              <FormInput
                label="Designation"
                name="customer_designation"
                value={formData.customer_designation}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
              <FormInput
                label="Mobile"
                name="customer_mobile"
                value={formData.customer_mobile}
                onChange={handleChange}
                readOnly={isReportLocked}
                required
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={isLoading}
            className="bg-green-600 text-white px-6 py-2 rounded hover:bg-green-700 transition disabled:bg-gray-400 no-print"
          >
            {isLoading ? "Saving..." : "Save Service"}
          </button>
        </form>
      </div>
    </div>
  );
}
