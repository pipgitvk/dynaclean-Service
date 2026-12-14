// import { NextResponse } from "next/server";
// import { v2 as cloudinary } from "cloudinary";
// import { getDbConnection } from "@/lib/db";
// import { jwtVerify } from "jose";

// // Cloudinary config
// cloudinary.config({
//   cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
//   api_key: process.env.CLOUDINARY_API_KEY,
//   api_secret: process.env.CLOUDINARY_API_SECRET,
// });

// export async function POST(req) {
//   try {
//     const token = req.cookies.get("token")?.value;
//     if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

//     const { payload } = await jwtVerify(token, new TextEncoder().encode(process.env.JWT_SECRET));
//     const username = payload.username;

//     const data = await req.formData();

//     // Extract fields
//     const fields = Object.fromEntries(data.entries());
//     const attachments = data.getAll("attachments");

//     const uploadedFiles = [];

//     for (const file of attachments) {
//       if (typeof file === "object") {
//         const buffer = Buffer.from(await file.arrayBuffer());
//         const upload = await new Promise((resolve, reject) => {
//           cloudinary.uploader.upload_stream(
//             { folder: "expense_attachments" },
//             (error, result) => {
//               if (error) reject(error);
//               else resolve(result.secure_url);
//             }
//           ).end(buffer);
//         });

//         uploadedFiles.push(upload);
//       }
//     }

//     const attachmentsStr = uploadedFiles.join(", ");

//     const conn = await getDbConnection();

//     await conn.execute(
//       `INSERT INTO expenses (
//         username, TravelDate, FromLocation, Tolocation, distance,
//         description, person_name, person_contact, ConveyanceMode,
//         TicketCost, HotelCost, MealsCost, OtherExpenses,
//         attachments, approval_status
//       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
//       [
//         username,
//         fields.TravelDate,
//         fields.FromLocation,
//         fields.Tolocation,
//         fields.distance,
//         fields.description,
//         fields.person_name,
//         fields.person_contact,
//         fields.ConveyanceMode,
//         fields.TicketCost,
//         fields.HotelCost,
//         fields.MealsCost,
//         fields.OtherExpenses,
//         attachmentsStr,
//         "Pending",
//       ]
//     );

//         // await conn.end();

//     return NextResponse.json({ success: true });
//   } catch (err) {
//     console.error("❌ Upload error:", err);
//     return NextResponse.json({ error: "Server error" }, { status: 500 });
//   }
// }






import { NextResponse } from "next/server";
// Removed Cloudinary import
// import { v2 as cloudinary } from "cloudinary";
import { getDbConnection } from "@/lib/db";
import { getJwtSecretBytes, getUsernameFromPayload } from "@/lib/auth";
import { jwtVerify } from "jose";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import fs from "fs/promises"; // For asynchronous file operations
import path from "path"; // For path manipulation
import {
  buildAttachmentApiUrl,
  buildAttachmentFileName,
  getExpenseAttachmentsDir,
} from "@/lib/expenseAttachments";
import {
  isExpenseCloudinaryEnabled,
  uploadExpenseBufferToCloudinary,
} from "@/lib/expenseCloudinaryUpload";
import {
  ensureExpenseDesignationColumn,
  ensureExpenseServiceIdColumn,
  ensureExpenseServiceTypeColumn,
  ensureExpenseStateColumn,
  ensureExpenseStatusColumn,
  ensureExpenseTrainClassColumn,
  ensureExpenseTravelModeColumn,
} from "@/lib/fetchExpenseDashboardRows";
import { isSbiTrainTravelMode } from "@/lib/sbiTravelOptions";
import {
  getSbiFoodExpenseError,
  getSbiHotelExpenseError,
} from "@/lib/sbiFoodExpenseRules";
import { INDIAN_STATES } from "@/lib/indianStates";

const UPLOAD_DIR = getExpenseAttachmentsDir();

const EXPENSE_LIST_SQL = `SELECT ID, TravelDate, FromLocation, Tolocation,
  TicketCost, HotelCost, MealsCost, OtherExpenses,
  approved_amount, payment_date, approval_status
  FROM expenses
  WHERE username = ?
  ORDER BY TravelDate DESC`;

async function getSessionUserFromCookies() {
  const cookieStore = await cookies();
  const token =
    cookieStore.get("impersonation_token")?.value ||
    cookieStore.get("token")?.value;
  if (!token) return null;
  const { payload } = await jwtVerify(token, getJwtSecretBytes());
  const username = getUsernameFromPayload(payload);
  if (!username) return null;
  const role = payload.role != null ? String(payload.role) : "";
  return { username, role };
}

export async function GET() {
  try {
    const session = await getSessionUserFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const conn = await getDbConnection();
    // Use query(), not execute() — prepared statements hit a mysql2 ".length" crash in this env.
    const [result] = await conn.query(EXPENSE_LIST_SQL, [session.username]);
    const rows = Array.isArray(result) ? result : [];
    return NextResponse.json({ rows, role: session.role });
  } catch (err) {
    console.error("GET /api/expenses:", err);
    return NextResponse.json({ error: "Failed to load expenses" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const session = await getSessionUserFromCookies();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { username } = session;

    const data = await req.formData();

    // Extract fields
    const fields = Object.fromEntries(data.entries());
    const attachments = data.getAll("attachments"); // This will contain File objects

    const savedFilePaths = [];

    // Ensure the upload directory exists (local fallback)
    await fs.mkdir(UPLOAD_DIR, { recursive: true });

    for (const file of attachments) {
      // Check if 'file' is actually a File object and not a string or other data
      if (file instanceof File) {
        const buffer = Buffer.from(await file.arrayBuffer());
        let storedUrl = null;

        if (isExpenseCloudinaryEnabled()) {
          try {
            storedUrl = await uploadExpenseBufferToCloudinary(buffer, file.name);
            console.log("✅ Expense attachment uploaded to Cloudinary");
          } catch (cloudErr) {
            console.error("Cloudinary expense upload failed, using local storage:", cloudErr);
          }
        }

        if (!storedUrl) {
          const fileName = buildAttachmentFileName(file.name);
          const filePath = path.join(UPLOAD_DIR, fileName);
          await fs.writeFile(filePath, buffer);
          console.log(`✅ File saved locally: ${filePath}`);
          storedUrl = buildAttachmentApiUrl(fileName);
        }

        savedFilePaths.push(storedUrl);
      } else {
        console.warn("⚠️ Skipped non-file attachment:", file);
      }
    }

    const attachmentsStr = savedFilePaths.join(", "); // Join all saved paths into a single string

    const conn = await getDbConnection();
    await ensureExpenseTravelModeColumn(conn);
    await ensureExpenseTrainClassColumn(conn);
    await ensureExpenseServiceTypeColumn(conn);
    await ensureExpenseServiceIdColumn(conn);
    await ensureExpenseStatusColumn(conn);
    await ensureExpenseDesignationColumn(conn);
    await ensureExpenseStateColumn(conn);

    const travelMode = String(fields.travel_mode || fields.ConveyanceMode || "").trim() || null;
    const expenseStatus = String(fields.expense_status || "").trim().toLowerCase() || null;
    const trainClassRaw = String(fields.train_class || "").trim();
    const trainClass = trainClassRaw || null;

    if (expenseStatus === "travel" && isSbiTrainTravelMode(travelMode) && !trainClass) {
      return NextResponse.json(
        { error: "Please select train class (Sleeper / AC)." },
        { status: 400 },
      );
    }

    const serviceType = String(fields.service_type || "").trim() || null;
    const serviceId = String(fields.service_id || "").trim() || null;
    if (expenseStatus && !serviceId) {
      return NextResponse.json(
        { error: "Please select an assigned service ID." },
        { status: 400 },
      );
    }
    if (expenseStatus && !serviceType) {
      return NextResponse.json(
        { error: "Please select service type (Installation or Complaint)." },
        { status: 400 },
      );
    }
    if (serviceId) {
      const [[ownsService]] = await conn.execute(
        `SELECT 1 AS ok FROM service_records WHERE service_id = ? AND assigned_to = ? LIMIT 1`,
        [serviceId, username],
      );
      if (!ownsService?.ok) {
        return NextResponse.json(
          { error: "Invalid service ID for your account." },
          { status: 400 },
        );
      }
    }

    const expenseState = String(fields.state || "").trim() || null;
    const needsExpenseState =
      expenseStatus === "food" || expenseStatus === "hotel";
    if (needsExpenseState && !expenseState) {
      return NextResponse.json({ error: "Please select state." }, { status: 400 });
    }
    if (expenseState && !INDIAN_STATES.includes(expenseState)) {
      return NextResponse.json({ error: "Invalid state selected." }, { status: 400 });
    }

    if (expenseStatus === "food") {
      const travelDate = fields.TravelDate;
      const [foodRows] = await conn.query(
        `SELECT COALESCE(SUM(MealsCost), 0) AS total
         FROM expenses
         WHERE username = ?
           AND LOWER(COALESCE(expense_status, '')) = 'food'
           AND TravelDate = ?
           AND COALESCE(approval_status, '') NOT IN ('Rejected')`,
        [username, travelDate],
      );
      const existingFoodTotal = Number(foodRows?.[0]?.total || 0);
      const foodError = getSbiFoodExpenseError({
        mealsCost: fields.MealsCost,
        existingTotalForDay: existingFoodTotal,
      });
      if (foodError) {
        return NextResponse.json({ error: foodError }, { status: 400 });
      }
    }

    if (expenseStatus === "hotel") {
      const travelDate = fields.TravelDate;
      const [hotelRows] = await conn.query(
        `SELECT COALESCE(SUM(HotelCost), 0) AS total
         FROM expenses
         WHERE username = ?
           AND LOWER(COALESCE(expense_status, '')) = 'hotel'
           AND TravelDate = ?
           AND COALESCE(approval_status, '') NOT IN ('Rejected')`,
        [username, travelDate],
      );
      const existingHotelTotal = Number(hotelRows?.[0]?.total || 0);
      const hotelError = getSbiHotelExpenseError({
        hotelCost: fields.HotelCost,
        existingTotalForDay: existingHotelTotal,
      });
      if (hotelError) {
        return NextResponse.json({ error: hotelError }, { status: 400 });
      }
    }

    await conn.query(
      `INSERT INTO expenses (
        username, TravelDate, FromLocation, Tolocation, distance,
        description, person_name, person_contact, designation, state, ConveyanceMode, travel_mode,
        train_class, expense_status, service_type, service_id,
        TicketCost, HotelCost, MealsCost, OtherExpenses,
        attachments, approval_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        username,
        fields.TravelDate,
        fields.FromLocation,
        fields.Tolocation,
        fields.distance,
        fields.description,
        fields.person_name,
        fields.person_contact,
        fields.designation || null,
        expenseState,
        travelMode,
        travelMode,
        isSbiTrainTravelMode(travelMode) ? trainClass : null,
        expenseStatus,
        serviceType,
        serviceId,
        fields.TicketCost,
        fields.HotelCost,
        fields.MealsCost,
        fields.OtherExpenses,
        attachmentsStr,
        "Pending",
      ],
    );

    revalidatePath("/user-dashboard/expenses");

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("❌ Expense submission error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}