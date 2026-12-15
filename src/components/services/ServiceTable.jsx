"use client";

import { useState, useEffect } from "react";
import { shouldShowServiceRecord } from "@/lib/serviceRecordVisibility";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Modal from "./Modal";
import ServiceReportPrintButton from "./ServiceReportPrintButton";
import {
  ENGINEER_SERVICE_STATUS_OPTIONS,
  engineerServiceStatusLabel,
  isEngineerReportFillAllowed,
  normalizeEngineerServiceStatus,
  serviceEngineerStatusFlag,
} from "@/lib/engineerServiceStatus";
import { isEngineerServiceReportsListRow } from "@/lib/engineerServiceReportsList";
import {
  engineerRescheduleLockTitle,
  isEngineerRescheduleLockedOnPlannedList,
  isEngineerStatusLockedOnPlannedList,
} from "@/lib/plannedServiceReportsVisibility";
import { plannedListCategory } from "@/lib/plannedListCategory";
import { isSparesRelatedStatus } from "@/lib/servicePendingStatus";
import {
  engineerStatusDisplayLabel,
  engineerStatusOptionLabel,
  isRejectedRescheduleRow,
  REJECTED_RESCHEDULE_DISPLAY_LABEL,
} from "@/lib/rescheduleApprovalStatus";

export default function ServiceTable({
  serviceRecords,
  role,
  plannedOnlyFilters = false,
  plannedComplaintCount = 0,
  plannedInstallationCount = 0,
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") || "";
  const initialServiceType = searchParams.get("service_type") || "";

  const [records, setRecords] = useState(serviceRecords);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortConfig, setSortConfig] = useState({ key: null, direction: "asc" });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(null);
  const [statusFilter, setStatusFilter] = useState(
    plannedOnlyFilters ? "PLANNED" : initialStatus.toUpperCase(),
  );
  const [serviceTypeFilter, setServiceTypeFilter] = useState(
    initialServiceType.toUpperCase(),
  );
  const [dateField, setDateField] = useState("complaint"); // "complaint" | "completed"
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [rescheduleModal, setRescheduleModal] = useState(null);
  const [rescheduleSaving, setRescheduleSaving] = useState(false);
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL;
  const dashboardPath = "user-dashboard";

  const canFillServiceReport = (record) =>
    !plannedOnlyFilters || isEngineerReportFillAllowed(record);

  const reportAcceptFirstMessage = "First accept the request";

  const notifyReportAcceptFirst = () => {
    alert(reportAcceptFirstMessage);
  };

  const renderBlockedReportButton = (label, compact) => (
    <span
      role="button"
      tabIndex={0}
      className={`relative group inline-block cursor-not-allowed rounded-md bg-gray-300 text-center text-sm text-gray-600 ${
        compact ? "px-3 py-1" : "px-3 py-2"
      }`}
      onClick={notifyReportAcceptFirst}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          notifyReportAcceptFirst();
        }
      }}
      aria-label={`${label} — ${reportAcceptFirstMessage}`}
    >
      {label}
      <span className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 hidden w-max max-w-[14rem] -translate-x-1/2 rounded-md bg-gray-900 px-2.5 py-1.5 text-center text-xs font-medium leading-snug text-white shadow-lg group-hover:block">
        {reportAcceptFirstMessage}
      </span>
    </span>
  );

  const reportHref = (record) => {
    const category =
      record.list_category || plannedListCategory(record);
    if (category === "COMPLAINT") {
      return `/user-dashboard/service-report-steps/${record.service_id}`;
    }
    if (category === "INSTALLATION") {
      return `/user-dashboard/installation-completion-video/${record.service_id}`;
    }
    return `/user-dashboard/complete-service/${record.service_id}`;
  };

  useEffect(() => {
    setRecords(serviceRecords);
  }, [serviceRecords]);

  useEffect(() => {
    if (plannedOnlyFilters) {
      setStatusFilter("PLANNED");
    } else {
      setStatusFilter((searchParams.get("status") || "").toUpperCase());
    }
    setServiceTypeFilter((searchParams.get("service_type") || "").toUpperCase());
  }, [searchParams, plannedOnlyFilters]);

  const getReportDateById = (record, reportId) => {
    const ids = parseReportIds(record.report_ids);
    const dates = String(record.report_dates || "")
      .split(",")
      .map((date) => date.trim());
    const index = ids.indexOf(String(reportId));
    return index >= 0 ? dates[index] || "" : "";
  };

  const handleRecordImagesUpdated = (serviceId, preCompletion, afterCompletion) => {
    setRecords((prev) =>
      prev.map((record) =>
        record.service_id === serviceId
          ? {
              ...record,
              pre_completion: preCompletion,
              after_completion: afterCompletion,
            }
          : record
      )
    );
    setSelectedService((prev) =>
      prev?.service_id === serviceId
        ? {
            ...prev,
            pre_completion: preCompletion,
            after_completion: afterCompletion,
          }
        : prev
    );
  };

  // Helper: format dates safely
  const formatDate = (value) => {
    if (!value) return "";
    if (value instanceof Date) return value.toDateString();
    if (!isNaN(Date.parse(value))) return new Date(value).toDateString();
    return value;
  };

  // Sort logic
  const sortedRecords = [...records].sort((a, b) => {
    if (sortConfig.key !== null) {
      const aValue = a[sortConfig.key] || "";
      const bValue = b[sortConfig.key] || "";
      if (aValue < bValue) return sortConfig.direction === "asc" ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === "asc" ? 1 : -1;
    }
    return 0;
  });

  // Universal search across all fields
  const filteredRecords = sortedRecords.filter((record) => {
    if (!searchTerm.trim()) return true;
    const lowerSearch = searchTerm.toLowerCase();
    return Object.values(record).some((value) =>
      value?.toString().toLowerCase().includes(lowerSearch)
    );
  });

  // Deduplicate by service_id first
  const uniqueRecords = Array.from(
    new Map(filteredRecords.map((r) => [r.service_id, r])).values()
  ).filter((record) => shouldShowServiceRecord(record));

  // Then filter by status (engineer reports page is PLANNED-only)
  const filteredByStatus = plannedOnlyFilters
    ? uniqueRecords.filter((record) => isEngineerServiceReportsListRow(record))
    : uniqueRecords.filter((record) =>
        statusFilter ? record.status?.toUpperCase() === statusFilter : true,
      );

  const filteredByServiceType = filteredByStatus.filter((record) =>
    serviceTypeFilter
      ? plannedListCategory(record) === serviceTypeFilter
      : true,
  );

  const filteredByDate = filteredByServiceType.filter((record) => {
    if (plannedOnlyFilters) return true;
    if (!dateFrom && !dateTo) return true;
    const ymd =
      dateField === "planned"
        ? record._filterPlannedYmd
        : dateField === "complaint"
          ? record._filterComplaintYmd
          : record._filterCompletedYmd;
    if (!ymd) return false;
    if (dateFrom && ymd < dateFrom) return false;
    if (dateTo && ymd > dateTo) return false;
    return true;
  });

  // Handlers
  const handleSort = (key) => {
    let direction = "asc";
    if (sortConfig.key === key && sortConfig.direction === "asc") {
      direction = "desc";
    }
    setSortConfig({ key, direction });
  };

  const getSortIndicator = (key) => {
    if (sortConfig.key !== key) return null;
    return sortConfig.direction === "asc" ? (
      <span className="ml-1">▲</span>
    ) : (
      <span className="ml-1">▼</span>
    );
  };

  const openDetailsModal = (record) => {
    setSelectedService(record);
    setIsModalOpen(true);
  };

  const closeDetailsModal = () => {
    setIsModalOpen(false);
    setSelectedService(null);
  };

  const handleResetSearch = () => {
    setSearchTerm("");
    setDateFrom("");
    setDateTo("");
  };

  const hasDateFilter = Boolean(dateFrom || dateTo);

  const parseReportIds = (reportIds) =>
    String(reportIds || "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean);

  const renderReportLinks = (record) => {
    const ids = parseReportIds(record.report_ids);
    if (!ids.length) {
      return <span className="text-gray-400">—</span>;
    }
    return (
      <div className="flex flex-wrap gap-x-2 gap-y-1">
        {ids.map((id, index) => (
          <span key={id}>
            <ServiceReportPrintButton
              serviceId={record.service_id}
              reportId={id}
              reportDate={getReportDateById(record, id)}
              dashboardPath={dashboardPath}
              preCompletion={record.pre_completion}
              afterCompletion={record.after_completion}
              onRecordImagesUpdated={(pre, after) =>
                handleRecordImagesUpdated(record.service_id, pre, after)
              }
              label={id}
              variant="link"
            />
            {index < ids.length - 1 ? "," : ""}
          </span>
        ))}
      </div>
    );
  };

  const tableColSpan = plannedOnlyFilters
    ? 8
    : (role === "ADMIN" ? 12 : 11) + (plannedOnlyFilters ? 1 : 0);

  const plannedServiceTypeLabel = (record) => {
    const cat = record.list_category || plannedListCategory(record);
    if (cat === "INSTALLATION") return "Installation";
    if (cat === "COMPLAINT") return "Complaint";
    return cat || "—";
  };

  const handleEngineerStatusChange = async (
    serviceId,
    nextStatus,
    reschedulePayload = null,
  ) => {
    const normalized = normalizeEngineerServiceStatus(nextStatus);
    let previousStatus = normalized;
    let previousRescheduleDate = null;
    let previousRescheduleNote = null;
    let previousServiceEngineerStatus = 0;

    setRecords((prev) => {
      const current = prev.find((r) => r.service_id === serviceId);
      previousStatus = normalizeEngineerServiceStatus(current?.engineer_status);
      previousRescheduleDate = current?.engineer_reschedule_date ?? null;
      previousRescheduleNote = current?.engineer_reschedule_note ?? null;
      previousServiceEngineerStatus =
        Number(current?.service_engineer_status) === 1
          ? 1
          : serviceEngineerStatusFlag(previousStatus);
      return prev.map((r) =>
        r.service_id === serviceId
          ? {
              ...r,
              engineer_status: normalized,
              service_engineer_status: serviceEngineerStatusFlag(normalized),
              ...(reschedulePayload
                ? {
                    engineer_reschedule_date: reschedulePayload.reschedule_date,
                    engineer_reschedule_note:
                      reschedulePayload.reschedule_note || null,
                  }
                : {}),
            }
          : r,
      );
    });

    try {
      const body = { engineer_status: normalized };
      if (normalized === "RESCHEDULE REQUEST" && reschedulePayload) {
        body.reschedule_date = reschedulePayload.reschedule_date;
        body.reschedule_note = reschedulePayload.reschedule_note ?? "";
      }

      const response = await fetch(
        `/api/service-records/${serviceId}/engineer-status`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Failed to save status");
      }
      const data = await response.json().catch(() => ({}));
      setRecords((prev) =>
        prev.map((r) =>
          r.service_id === serviceId
            ? {
                ...r,
                ...(data.service_engineer_status !== undefined
                  ? {
                      service_engineer_status: data.service_engineer_status,
                    }
                  : {}),
                ...(data.engineer_reschedule_date !== undefined
                  ? {
                      engineer_reschedule_date: data.engineer_reschedule_date,
                      engineer_reschedule_note: data.engineer_reschedule_note,
                    }
                  : {}),
                ...(data.assigned_to !== undefined
                  ? { assigned_to: data.assigned_to }
                  : {}),
              }
            : r,
        ),
      );
    } catch (error) {
      setRecords((prev) =>
        prev.map((r) =>
          r.service_id === serviceId
            ? {
                ...r,
                engineer_status: previousStatus,
                service_engineer_status: previousServiceEngineerStatus,
                engineer_reschedule_date: previousRescheduleDate,
                engineer_reschedule_note: previousRescheduleNote,
              }
            : r,
        ),
      );
      alert(error?.message || "Could not update status. Please try again.");
      throw error;
    }
  };

  const openRescheduleModal = (record) => {
    const previousStatus = normalizeEngineerServiceStatus(
      record.engineer_status,
    );
    const dateRaw = record.engineer_reschedule_date;
    const date =
      dateRaw && String(dateRaw).trim() ? String(dateRaw).slice(0, 10) : "";
    setRescheduleModal({
      serviceId: record.service_id,
      previousStatus,
      date,
      note: record.engineer_reschedule_note || "",
    });
  };

  const closeRescheduleModal = () => {
    if (rescheduleSaving) return;
    setRescheduleModal(null);
  };

  const submitRescheduleModal = async (event) => {
    event.preventDefault();
    if (!rescheduleModal?.date?.trim()) {
      alert("Please select a reschedule date.");
      return;
    }
    if (!String(rescheduleModal.note ?? "").trim()) {
      alert("Please enter a reschedule note.");
      return;
    }
    setRescheduleSaving(true);
    try {
      await handleEngineerStatusChange(
        rescheduleModal.serviceId,
        "RESCHEDULE REQUEST",
        {
          reschedule_date: rescheduleModal.date,
          reschedule_note: rescheduleModal.note,
        },
      );
      setRescheduleModal(null);
    } catch {
      // handleEngineerStatusChange already shows alert and rolls back state
    } finally {
      setRescheduleSaving(false);
    }
  };

  const renderEngineerStatusCell = (record) => {
    if (!plannedOnlyFilters) return null;
    const pendingReschedule =
      rescheduleModal?.serviceId === record.service_id;
    const value = pendingReschedule
      ? rescheduleModal.previousStatus
      : normalizeEngineerServiceStatus(record.engineer_status);
    if (isEngineerStatusLockedOnPlannedList(record)) {
      return (
        <span
          className="inline-block min-w-[9rem] rounded-md border border-green-200 bg-green-50 px-2 py-1.5 text-xs font-medium text-green-800 sm:text-sm"
          title="Accepted — change only if accept log was removed from incomplete service reports"
        >
          {engineerServiceStatusLabel(value)}
        </span>
      );
    }
    if (isEngineerRescheduleLockedOnPlannedList(record)) {
      return (
        <span
          className="inline-block min-w-[9rem] rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs font-medium text-amber-900 sm:text-sm"
          title={engineerRescheduleLockTitle()}
        >
          {engineerStatusDisplayLabel(record)}
        </span>
      );
    }
    const statusSelect = (
      <select
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          if (next === "RESCHEDULE REQUEST") {
            openRescheduleModal(record);
            return;
          }
          handleEngineerStatusChange(record.service_id, next);
        }}
        className={`w-full min-w-[9rem] rounded-md border bg-white px-2 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 ${
          isRejectedRescheduleRow(record)
            ? "border-red-300 focus:ring-red-200"
            : "border-gray-300"
        }`}
        aria-label="Status by Engineer"
      >
        {ENGINEER_SERVICE_STATUS_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {engineerStatusOptionLabel(record, opt.value)}
          </option>
        ))}
      </select>
    );

    if (isRejectedRescheduleRow(record)) {
      return (
        <div className="min-w-[9rem]">
          <div
            className="mb-1.5 rounded-md border border-red-200 bg-red-50 px-2 py-1 text-center text-xs font-semibold text-red-800 sm:text-sm"
            role="status"
          >
            {REJECTED_RESCHEDULE_DISPLAY_LABEL}
          </div>
          {statusSelect}
        </div>
      );
    }

    return statusSelect;
  };

  const totalPlannedCount =
    plannedComplaintCount + plannedInstallationCount;

  const setPlannedCategoryFilter = (type) => {
    const next = String(type || "").toUpperCase();
    setServiceTypeFilter(next);
    const params = new URLSearchParams();
    params.set("status", "PLANNED");
    if (next) params.set("service_type", next);
    router.replace(
      `/user-dashboard/view_service_reports?${params.toString()}`,
    );
  };

  const plannedCategoryFilters = [
    { key: "", label: "All", count: totalPlannedCount },
    { key: "COMPLAINT", label: "Complaint", count: plannedComplaintCount },
    {
      key: "INSTALLATION",
      label: "Installation",
      count: plannedInstallationCount,
    },
  ];

  return (
    <div className="flex justify-center items-center bg-gray-50 py-6 px-4">
      <div className="bg-white shadow-xl rounded-lg w-full overflow-hidden">
        {plannedOnlyFilters ? (
          <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
            <span className="text-xs font-medium text-gray-600 mr-1">
              Type
            </span>
            {plannedCategoryFilters.map(({ key, label, count }) => {
              const active = serviceTypeFilter === key;
              return (
                <button
                  key={key || "ALL"}
                  type="button"
                  onClick={() => setPlannedCategoryFilter(key)}
                  className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-blue-600 text-white shadow-sm"
                      : key === "COMPLAINT"
                        ? "bg-red-100 text-red-800 hover:bg-red-200"
                        : key === "INSTALLATION"
                          ? "bg-sky-100 text-sky-800 hover:bg-sky-200"
                          : "bg-indigo-100 text-indigo-800 hover:bg-indigo-200"
                  }`}
                >
                  {label}
                  <span className={active ? "opacity-90" : "opacity-75"}>
                    {" "}
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        ) : null}
        {/* Search + Reset */}
        <div className="px-4 py-4 flex gap-2">
          <input
            type="text"
            placeholder="Search records..."
            className="p-3 w-full border border-gray-300 rounded-lg shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <button
            onClick={handleResetSearch}
            className="px-4 py-2 bg-gray-300 rounded-lg hover:bg-gray-400 transition-colors duration-200"
          >
            Reset
          </button>
        </div>

        {!plannedOnlyFilters ? (
          <div className="flex flex-wrap items-end gap-3 mb-4 px-4 pb-2 border-b border-gray-100">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600">
                Filter by date
              </label>
              <select
                value={dateField}
                onChange={(e) => setDateField(e.target.value)}
                className="p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
              >
                <option value="complaint">Complaint date</option>
                <option value="completed">Completed date</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600">From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-gray-600">To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="p-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            {hasDateFilter && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                }}
                className="px-3 py-2 rounded-lg bg-slate-200 text-slate-800 text-sm hover:bg-slate-300"
              >
                Clear dates
              </button>
            )}
          </div>
        ) : null}

        {!plannedOnlyFilters ? (
          <div className="flex flex-wrap gap-2 mb-4 px-4">
            {[
              "COMPLETED",
              "PENDING FOR SPARES",
              "REQUIRES THE SPARES",
              "PENDING DUE TO LESS KNOWLEDGE",
              "PENDING",
              "WORKED",
              "PLANNED",
            ].map((status) => (
              <button
                key={status}
                onClick={() => setStatusFilter(status)}
                className={`px-4 py-2 rounded-lg font-medium text-white transition-colors duration-200 ${
                  statusFilter === status
                    ? "bg-blue-600"
                    : status === "COMPLETED"
                      ? "bg-green-500 hover:bg-green-600"
                      : status === "PENDING FOR SPARES" ||
                          status === "REQUIRES THE SPARES"
                        ? "bg-orange-500 hover:bg-orange-600"
                        : status === "WORKED"
                          ? "bg-amber-500 hover:bg-amber-600"
                          : status === "PLANNED"
                            ? "bg-sky-500 hover:bg-sky-600"
                            : "bg-red-500 hover:bg-red-600"
                }`}
              >
                {status}
              </button>
            ))}
            {statusFilter && (
              <button
                onClick={() => setStatusFilter("")}
                className="px-4 py-2 rounded-lg bg-gray-400 text-white hover:bg-gray-500 transition-colors duration-200"
              >
                Clear Filter
              </button>
            )}
          </div>
        ) : null}

        {/* Table (visible on larger screens) */}
        <div className="hidden md:block overflow-x-auto overflow-y-auto max-h-[min(75vh,960px)] min-h-[420px]">
          <table className="min-w-full table-fixed text-sm text-gray-700">
            <thead className="bg-blue-600 text-white sticky top-0">
              <tr>
                {plannedOnlyFilters ? (
                  <>
                    <th
                      onClick={() => handleSort("service_id")}
                      className="px-4 py-3 text-left cursor-pointer w-[5.5rem]"
                    >
                      Service ID {getSortIndicator("service_id")}
                    </th>
                    <th
                      onClick={() => handleSort("planned_date")}
                      className="px-4 py-3 text-left cursor-pointer w-[7rem]"
                    >
                      Planned Date {getSortIndicator("planned_date")}
                    </th>
                    <th
                      onClick={() => handleSort("installed_address")}
                      className="px-4 py-3 text-left cursor-pointer min-w-[12rem]"
                    >
                      Installation Address{" "}
                      {getSortIndicator("installed_address")}
                    </th>
                    <th
                      onClick={() => handleSort("service_type")}
                      className="px-4 py-3 text-left cursor-pointer w-[6.5rem]"
                    >
                      Service Type {getSortIndicator("service_type")}
                    </th>
                    <th
                      onClick={() => handleSort("model")}
                      className="px-4 py-3 text-left cursor-pointer w-[6rem]"
                    >
                      Model No. {getSortIndicator("model")}
                    </th>
                    <th className="px-4 py-3 text-left min-w-[9rem]">
                      Site Contact
                    </th>
                    <th className="px-4 py-3 text-left min-w-[10rem]">
                      Status by Engineer
                    </th>
                    <th className="px-4 py-3 text-left w-[8.5rem]">Actions</th>
                  </>
                ) : (
                  <>
                    <th
                      onClick={() => handleSort("service_id")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Service ID {getSortIndicator("service_id")}
                    </th>
                    <th
                      onClick={() => handleSort("complaint_date")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Complaint Date {getSortIndicator("complaint_date")}
                    </th>
                    <th
                      onClick={() => handleSort("planned_date")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Planned Date {getSortIndicator("planned_date")}
                    </th>
                    <th
                      onClick={() => handleSort("complaint_summary")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Complaint Summary {getSortIndicator("complaint_summary")}
                    </th>
                    <th
                      onClick={() => handleSort("installed_address")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Installed Address {getSortIndicator("installed_address")}
                    </th>
                    <th
                      onClick={() => handleSort("assigned_to")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Assign To {getSortIndicator("assigned_to")}
                    </th>
                    <th
                      onClick={() => handleSort("service_type")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Service Type {getSortIndicator("service_type")}
                    </th>
                    <th
                      onClick={() => handleSort("status")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Status {getSortIndicator("status")}
                    </th>
                    <th
                      onClick={() => handleSort("completed_date")}
                      className="px-6 py-3 text-left cursor-pointer"
                    >
                      Complete Date {getSortIndicator("completed_date")}
                    </th>
                    <th className="px-6 py-3 text-left">Reports</th>
                    {role === "ADMIN" && (
                      <th className="px-6 py-3 text-left">Company Cost</th>
                    )}
                    <th className="px-6 py-3 text-left text-sm font-medium">
                      Actions
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {filteredByDate.length === 0 ? (
                <tr>
                  <td
                    colSpan={tableColSpan}
                    className="px-6 py-3 text-center text-gray-500"
                  >
                    No service records found.
                  </td>
                </tr>
              ) : (
                filteredByDate.map((record) => {
                  const hasReport = record.attachments;
                  let rowBackgroundColor = "";
                  if (record.status?.toUpperCase() === "COMPLETED")
                    rowBackgroundColor = "bg-green-50";
                  else if (isSparesRelatedStatus(record.status))
                    rowBackgroundColor = "bg-orange-100";
                  else if (record.status?.toUpperCase() === "WORKED")
                    rowBackgroundColor = "bg-amber-50";
                  else if (record.status?.toUpperCase() === "PLANNED")
                    rowBackgroundColor = "bg-sky-50";

                  return (
                    <tr
                      key={record.service_id}
                      className={`hover:bg-blue-50 transition-all duration-200 ${rowBackgroundColor}`}
                    >
                      {plannedOnlyFilters ? (
                        <>
                          <td className="px-4 py-3 align-top">
                            {record.service_id}
                          </td>
                          <td className="px-4 py-3 align-top whitespace-nowrap">
                            {record.planned_date
                              ? formatDate(record.planned_date)
                              : "—"}
                          </td>
                          <td className="px-4 py-3 align-top text-xs leading-relaxed break-words">
                            {record.installed_address}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {plannedServiceTypeLabel(record)}
                          </td>
                          <td className="px-4 py-3 align-top">
                            {record.model || "—"}
                          </td>
                          <td className="px-4 py-3 align-top text-xs">
                            <div className="font-medium text-gray-800">
                              {record.site_person && record.site_person !== "N/A"
                                ? record.site_person
                                : "—"}
                            </div>
                            <div className="text-gray-600 mt-0.5">
                              {record.site_contact &&
                              record.site_contact !== "N/A"
                                ? record.site_contact
                                : "—"}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {renderEngineerStatusCell(record)}
                          </td>
                          <td className="px-4 py-3 align-top text-sm font-medium">
                            <div className="flex flex-col space-y-2">
                              {canFillServiceReport(record) ? (
                                <Link
                                  href={reportHref(record)}
                                  className="inline-block px-3 py-1 text-sm bg-purple-500 text-white rounded-md hover:bg-purple-600 text-center"
                                >
                                  +Report
                                </Link>
                              ) : (
                                renderBlockedReportButton("+Report", true)
                              )}
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-6 py-3">{record.service_id}</td>
                          <td className="px-6 py-3">
                            {formatDate(record.complaint_date)}
                          </td>
                          <td className="px-6 py-3">
                            {record.planned_date
                              ? formatDate(record.planned_date)
                              : "—"}
                          </td>
                          <td className="px-6 py-3">
                            {record.complaint_summary}
                          </td>
                          <td className="px-6 py-3">
                            {record.installed_address}
                          </td>
                          <td className="px-6 py-3">{record.assigned_to}</td>
                          <td className="px-6 py-3">{record.service_type}</td>
                          <td className="px-6 py-3">{record.status}</td>
                          <td className="px-6 py-3">
                            {formatDate(record.completed_date)}
                          </td>
                          <td className="px-6 py-3">
                            {renderReportLinks(record)}
                          </td>
                          {role === "ADMIN" && (
                            <td className="px-6 py-3">
                              {record.company_cost ? (
                                record.company_cost
                              ) : (
                                <Link
                                  href={`/user-dashboard/warranty/service-records/cost/${record.service_id}`}
                                  className="inline-block px-3 py-1 text-sm bg-blue-500 text-white rounded-md hover:bg-blue-600"
                                >
                                  Update Cost
                                </Link>
                              )}
                            </td>
                          )}
                          <td className="px-6 py-3 text-right text-sm font-medium">
                            <div className="flex flex-col space-y-2">
                              {role === "ADMIN" &&
                                record.status?.toUpperCase() !==
                                  "COMPLETED" && (
                                  <Link
                                    href={`/user-dashboard/assign-service/${record.service_id}`}
                                    className="inline-block px-3 py-1 text-sm bg-indigo-500 text-white rounded-md hover:bg-indigo-600 text-center"
                                  >
                                    Assign
                                  </Link>
                                )}
                              {canFillServiceReport(record) ? (
                                <Link
                                  href={reportHref(record)}
                                  className="inline-block px-3 py-1 text-sm bg-purple-500 text-white rounded-md hover:bg-purple-600 text-center"
                                >
                                  +Report
                                </Link>
                              ) : (
                                renderBlockedReportButton("+Report", true)
                              )}
                              {(isSparesRelatedStatus(record.status) ||
                                record.status?.toUpperCase() ===
                                  "COMPLETED") && (
                                <Link
                                  href={
                                    record.quote_id
                                      ? `/user-dashboard/quotations/${record.quote_id}`
                                      : {
                                          pathname:
                                            "/user-dashboard/quotations/new",
                                          query: {
                                            serviceId: record.service_id,
                                            serialNumber: record.serial_number,
                                          },
                                        }
                                  }
                                  className="inline-block px-2 py-1 text-xs bg-yellow-600 text-white rounded-md hover:bg-yellow-700 text-center"
                                >
                                  {record.quote_id
                                    ? "View Quote"
                                    : "Quotation"}
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={() => openDetailsModal(record)}
                                className="inline-block px-3 py-1 text-sm bg-gray-600 text-white rounded-md hover:bg-gray-700 text-center"
                              >
                                View Details
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Card view (visible on small screens) */}
        <div className="md:hidden p-4 space-y-4">
          {filteredByDate.length === 0 ? (
            <div className="text-center text-gray-500 py-4">
              No service records found.
            </div>
          ) : (
            filteredByDate.map((record) => {
              const hasReport = record.attachments;
              let cardBackgroundColor = "";
              if (record.status?.toUpperCase() === "COMPLETED")
                cardBackgroundColor = "bg-green-50";
              else if (isSparesRelatedStatus(record.status))
                cardBackgroundColor = "bg-orange-100";
              else if (record.status?.toUpperCase() === "WORKED")
                cardBackgroundColor = "bg-amber-50";
              else if (record.status?.toUpperCase() === "PLANNED")
                cardBackgroundColor = "bg-sky-50";

              return (
                <div
                  key={record.service_id}
                  className={`bg-white shadow-md rounded-lg p-4 space-y-2 ${cardBackgroundColor}`}
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-lg text-blue-600">
                      Service ID: {record.service_id}
                    </span>
                    {!plannedOnlyFilters ? (
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-semibold ${
                          record.status?.toUpperCase() === "COMPLETED"
                            ? "bg-green-200 text-green-800"
                            : isSparesRelatedStatus(record.status)
                              ? "bg-orange-200 text-orange-800"
                              : record.status?.toUpperCase() === "PLANNED"
                                ? "bg-sky-200 text-sky-800"
                                : "bg-gray-200 text-gray-800"
                        }`}
                      >
                        {record.status}
                      </span>
                    ) : null}
                  </div>
                  {plannedOnlyFilters ? (
                    <div className="space-y-2 text-sm text-gray-600">
                      <p>
                        <span className="font-semibold text-gray-800">
                          Planned Date:
                        </span>{" "}
                        {record.planned_date
                          ? formatDate(record.planned_date)
                          : "—"}
                      </p>
                      <p>
                        <span className="font-semibold text-gray-800">
                          Installation Address:
                        </span>{" "}
                        {record.installed_address}
                      </p>
                      <p>
                        <span className="font-semibold text-gray-800">
                          Service Type:
                        </span>{" "}
                        {plannedServiceTypeLabel(record)}
                      </p>
                      <p>
                        <span className="font-semibold text-gray-800">
                          Model No.:
                        </span>{" "}
                        {record.model || "—"}
                      </p>
                      <p>
                        <span className="font-semibold text-gray-800">
                          Site Contact:
                        </span>{" "}
                        {record.site_person && record.site_person !== "N/A"
                          ? record.site_person
                          : "—"}
                        {" · "}
                        {record.site_contact && record.site_contact !== "N/A"
                          ? record.site_contact
                          : "—"}
                      </p>
                      <div>
                        <span className="font-semibold text-gray-800 block mb-1">
                          Status by Engineer
                        </span>
                        {renderEngineerStatusCell(record)}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <p className="text-gray-500">
                          <span className="font-semibold text-gray-700">
                            Complaint Date:
                          </span>{" "}
                          {formatDate(record.complaint_date)}
                        </p>
                        <p className="text-gray-500">
                          <span className="font-semibold text-gray-700">
                            Planned Date:
                          </span>{" "}
                          {record.planned_date
                            ? formatDate(record.planned_date)
                            : "—"}
                        </p>
                        <p className="text-gray-500">
                          <span className="font-semibold text-gray-700">
                            Assigned To:
                          </span>{" "}
                          {record.assigned_to}
                        </p>
                        <p className="text-gray-500">
                          <span className="font-semibold text-gray-700">
                            Service Type:
                          </span>{" "}
                          {record.service_type}
                        </p>
                      </div>
                      <div className="border-t border-gray-200 pt-2">
                        <p className="text-gray-500">
                          <span className="font-semibold text-gray-700">
                            Summary:
                          </span>{" "}
                          {record.complaint_summary}
                        </p>
                        <p className="text-gray-500">
                          <span className="font-semibold text-gray-700">
                            Address:
                          </span>{" "}
                          {record.installed_address}
                        </p>
                        <p className="text-gray-500 mt-1">
                          <span className="font-semibold text-gray-700">
                            Reports:
                          </span>{" "}
                          {renderReportLinks(record)}
                        </p>
                      </div>
                    </>
                  )}
                  {role === "ADMIN" && (
                    <div className="border-t border-gray-200 pt-2">
                      <p className="text-gray-500">
                        <span className="font-semibold text-gray-700">
                          Company Cost:
                        </span>{" "}
                        {record.company_cost ? (
                          record.company_cost
                        ) : (
                          <Link
                            href={`/user-dashboard/warranty/service-records/cost/${record.service_id}`}
                            className="inline-block px-3 py-1 text-sm bg-blue-500 text-white rounded-md hover:bg-blue-600"
                          >
                            Update Cost
                          </Link>
                        )}
                      </p>
                    </div>
                  )}
                  <div className="flex flex-col space-y-2 mt-4">
                    {role === "ADMIN" &&
                      record.status?.toUpperCase() !== "COMPLETED" && (
                        <Link
                          href={`/user-dashboard/assign-service/${record.service_id}`}
                          className="px-3 py-2 text-sm bg-indigo-500 text-white rounded-md hover:bg-indigo-600 text-center"
                        >
                          Assign
                        </Link>
                      )}
                    {canFillServiceReport(record) ? (
                      <Link
                        href={reportHref(record)}
                        className="px-3 py-2 text-sm bg-purple-500 text-white rounded-md hover:bg-purple-600 text-center"
                      >
                        + Make Report
                      </Link>
                    ) : (
                      renderBlockedReportButton("+ Make Report", false)
                    )}
                    {(isSparesRelatedStatus(record.status) ||
                      record.status?.toUpperCase() === "COMPLETED") && (
                      <Link
                        href={
                          record.quote_id
                            ? `/user-dashboard/quotations/${record.quote_id}`
                            : {
                                pathname: "/user-dashboard/quotations/new",
                                query: {
                                  serviceId: record.service_id,
                                  serialNumber: record.serial_number,
                                },
                              }
                        }
                        className="inline-block px-3 py-1 text-sm bg-yellow-600 text-white rounded-md hover:bg-yellow-700 text-center"
                      >
                        {" "}
                        {record.quote_id ? "View Quotationss" : "Quotation"}   {" "}
                      </Link>
                    )}
                    {!plannedOnlyFilters ? (
                      <button
                        type="button"
                        onClick={() => openDetailsModal(record)}
                        className="px-3 py-2 text-sm bg-gray-600 text-white rounded-md hover:bg-gray-700 text-center"
                      >
                        View Details
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={closeDetailsModal}
        title={`Service Details (ID: ${selectedService?.service_id})`}
        selectedService={selectedService}
        baseUrl={baseUrl}
      />

      {rescheduleModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reschedule-request-title"
        >
          <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
            <h3
              id="reschedule-request-title"
              className="text-lg font-semibold text-gray-900"
            >
              Reschedule request
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              Service ID: {rescheduleModal.serviceId}
            </p>
            <form onSubmit={submitRescheduleModal} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="reschedule-date"
                  className="block text-sm font-medium text-gray-700"
                >
                  Requested date
                </label>
                <input
                  id="reschedule-date"
                  type="date"
                  required
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  value={rescheduleModal.date}
                  onChange={(e) =>
                    setRescheduleModal((prev) =>
                      prev ? { ...prev, date: e.target.value } : prev,
                    )
                  }
                  disabled={rescheduleSaving}
                />
              </div>
              <div>
                <label
                  htmlFor="reschedule-note"
                  className="block text-sm font-medium text-gray-700"
                >
                  Note
                </label>
                <textarea
                  id="reschedule-note"
                  rows={4}
                  required
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="Reason for reschedule…"
                  value={rescheduleModal.note}
                  onChange={(e) =>
                    setRescheduleModal((prev) =>
                      prev ? { ...prev, note: e.target.value } : prev,
                    )
                  }
                  disabled={rescheduleSaving}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeRescheduleModal}
                  disabled={rescheduleSaving}
                  className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={rescheduleSaving}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {rescheduleSaving ? "Saving…" : "Submit request"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}