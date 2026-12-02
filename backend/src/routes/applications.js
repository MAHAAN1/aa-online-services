import { failure } from "../security/safe-log.js";
import { rollbackUnpublished } from "../services/rollback.js";
import express from "express";
import crypto from "crypto";
import {
  uploads,
  signedLifetime,
  retentionDeadline,
  shortText,
  trackArgs,
} from "../security/uploads.js";
import { issueCheckout } from "../security/tokens.js";
import { applicationQuote } from "../security/quotes.js";

import { supabase } from "../services/supabase.js";
import adminAuth from "../middleware/adminAuth.js";

const router = express.Router();

const BUCKET = "aa-order-documents";

const APPLICATION_STATUSES = [
  "documents_pending",
  "documents_received",
  "ready_to_apply",
  "application_in_progress",
  "submitted",
  "completed",
  "on_hold",
  "rejected",
  "cancelled",
];

const clean = (value) =>
  typeof value === "string" ? value.trim() : (value ?? null);

/*
|--------------------------------------------------------------------------
| CUSTOMER - CREATE APPLICATION
|--------------------------------------------------------------------------
|
| This creates the application record and uploads the customer's
| required documents.
|
| Payment is deliberately NOT handled here.
| We will connect Razorpay after this route is tested.
|
*/

router.get("/quote", (req, res) => {
  const { application_type, application_name, notification_number } = req.query;
  const pricing = applicationQuote(
    application_type,
    application_name,
    notification_number,
  );
  return pricing
    ? res.json({ status: "ok", pricing })
    : res
        .status(409)
        .json({
          status: "error",
          message:
            "This application does not have a verified fee. Please send an enquiry.",
        });
});

router.post("/create", uploads, async (req, res) => {
  const uploadedPaths = [];
  let unpublishedId;

  try {
    const {
      customer_name,
      phone,
      customer_email,

      application_type,
      application_name,
      notification_number,

      application_start_date,
      application_end_date,

      government_fee,
      service_fee,

      document_requirements = "[]",
    } = req.body;

    /*
      |--------------------------------------------------------------------------
      | VALIDATION
      |--------------------------------------------------------------------------
      */

    if (
      !shortText(customer_name) ||
      !shortText(phone, 12) ||
      (customer_email && !shortText(customer_email, 254))
    ) {
      return res.status(400).json({
        status: "error",
        message: "Customer name and phone are required.",
      });
    }

    if (!/^[0-9]{10}$/.test(clean(phone))) {
      return res.status(400).json({
        status: "error",
        message: "Please enter a valid 10-digit phone number.",
      });
    }

    if (
      customer_email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(customer_email))
    ) {
      return res.status(400).json({
        status: "error",
        message: "Please enter a valid email address.",
      });
    }

    if (!["job", "scholarship"].includes(application_type)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid application type.",
      });
    }

    if (!shortText(application_name, 300)) {
      return res.status(400).json({
        status: "error",
        message: "Application name is required.",
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Please upload the required documents.",
      });
    }

    /*
      |--------------------------------------------------------------------------
      | PARSE JSON DATA
      |--------------------------------------------------------------------------
      */

    let parsedRequirements;
    try {
      parsedRequirements =
        typeof document_requirements === "string"
          ? JSON.parse(document_requirements)
          : document_requirements || [];
    } catch {
      return res
        .status(400)
        .json({ status: "error", message: "Invalid document requirements." });
    }

    /*
      |--------------------------------------------------------------------------
      | APPLICATION NUMBER
      |--------------------------------------------------------------------------
      */

    if (
      !Array.isArray(parsedRequirements) ||
      parsedRequirements.length > 20 ||
      parsedRequirements.some(
        (v) =>
          !v ||
          typeof v !== "object" ||
          (v.name && !shortText(v.name, 200)) ||
          (v.category && !shortText(v.category, 100)),
      )
    )
      return res
        .status(400)
        .json({ status: "error", message: "Invalid document requirements." });
    const randomPart = crypto.randomBytes(12).toString("hex").toUpperCase();

    const datePart = new Date().toISOString().slice(0, 10).replaceAll("-", "");

    const orderNumber = `AA-APP-${datePart}-${randomPart}`;

    /*
      |--------------------------------------------------------------------------
      | FEES
      |--------------------------------------------------------------------------
      */

    const pricing = applicationQuote(
      application_type,
      application_name,
      notification_number,
    );
    if (!pricing)
      return res
        .status(409)
        .json({
          status: "error",
          message:
            "This application does not have a verified fee. Please send an enquiry.",
        });
    const {
      government_fee: governmentFeeValue,
      service_fee: serviceFeeValue,
      total_amount: totalAmount,
    } = pricing;
    if (
      typeof government_fee !== "string" ||
      typeof service_fee !== "string" ||
      Number(government_fee) !== governmentFeeValue ||
      Number(service_fee) !== serviceFeeValue
    )
      return res
        .status(409)
        .json({
          status: "error",
          message: "The approved fee changed. Refresh the application quote.",
        });
    const deleteAt = retentionDeadline();
    /*
      |--------------------------------------------------------------------------
      | UPLOAD DOCUMENTS
      |--------------------------------------------------------------------------
      */

    const uploadedDocuments = [];

    for (let index = 0; index < req.files.length; index++) {
      const file = req.files[index];

      const safeFileName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");

      const storagePath = `applications/${orderNumber}/${Date.now()}-${index}-${safeFileName}`;

      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, file.buffer, {
          contentType: file.mimetype || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) {
        throw uploadError;
      }

      uploadedPaths.push(storagePath);

      const requirement = parsedRequirements[index] || {};

      uploadedDocuments.push({
        original_name: file.originalname,

        storage_path: storagePath,

        file_type: file.mimetype || null,

        file_size: file.size || null,

        required_document_name: requirement.name || file.originalname,

        document_category: requirement.category || "application",

        is_application_document: true,
      });
    }

    /*
      |--------------------------------------------------------------------------
      | CREATE ORDER
      |--------------------------------------------------------------------------
      |
      | We still use the existing orders table so the existing
      | Admin + Track Order systems can see the application.
      |
      */

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        order_number: orderNumber,

        customer_name: clean(customer_name),

        phone: clean(phone),

        customer_email: clean(customer_email),

        service_id: null,

        service:
          application_type === "job"
            ? "Government Job Application"
            : "Scholarship Application",

        copies: 1,

        color_mode: "bw",

        sides: "single",

        lamination: false,

        spiral_binding: false,

        notes: `${application_name} | Application Service`,

        status: "received",

        payment_status: "pending",

        amount: totalAmount,

        delete_at: deleteAt,
        document_path: uploadedDocuments[0]?.storage_path || null,
      })
      .select()
      .single();

    if (orderError) throw orderError;
    unpublishedId = order.id;

    /*
      |--------------------------------------------------------------------------
      | CREATE APPLICATION
      |--------------------------------------------------------------------------
      */

    const { data: application, error: applicationError } = await supabase
      .from("service_applications")
      .insert({
        order_id: order.id,

        application_type: application_type,

        application_name: clean(application_name),

        notification_number: clean(notification_number),

        notification_pdf_url: null,

        application_start_date: application_start_date || null,

        application_end_date: application_end_date || null,

        government_fee: governmentFeeValue,

        service_fee: serviceFeeValue,

        total_amount: totalAmount,

        application_status: "documents_received",

        customer_details: {
          name: clean(customer_name),
          phone: clean(phone),
          email: clean(customer_email),
        },
      })
      .select()
      .single();

    if (applicationError) {
      throw applicationError;
    }

    /*
      |--------------------------------------------------------------------------
      | SAVE DOCUMENT RECORDS
      |--------------------------------------------------------------------------
      */

    const documentRows = uploadedDocuments.map((document) => ({
      order_id: order.id,

      application_id: application.id,

      original_name: document.original_name,

      storage_path: document.storage_path,

      file_type: document.file_type,

      file_size: document.file_size,

      required_document_name: document.required_document_name,

      document_category: document.document_category,

      is_application_document: true,

      delete_at: deleteAt,
    }));

    const { data: documents, error: documentsError } = await supabase
      .from("order_documents")
      .insert(documentRows)
      .select();

    if (documentsError) {
      throw documentsError;
    }

    /*
      |--------------------------------------------------------------------------
      | RESPONSE
      |--------------------------------------------------------------------------
      */

    return res.status(201).json({
      status: "ok",

      message: "Application created successfully.",

      checkout_token: issueCheckout(order.id),
      order: {
        id: order.id,
        order_number: order.order_number,
        amount: order.amount,
        status: order.status,
        payment_status: order.payment_status,
      },
      application: {
        application_name: application.application_name,
        application_status: application.application_status,
      },
      documents: (documents || []).map(
        ({ original_name, file_type, file_size }) => ({
          original_name,
          file_type,
          file_size,
        }),
      ),

      pricing: {
        government_fee: governmentFeeValue,

        service_fee: serviceFeeValue,

        total_amount: totalAmount,
      },
    });
  } catch (error) {
    failure("Create application error:", error);

    /*
      |--------------------------------------------------------------------------
      | CLEANUP UPLOADED FILES
      |--------------------------------------------------------------------------
      */

    await rollbackUnpublished(supabase, BUCKET, uploadedPaths, unpublishedId);

    return res.status(500).json({
      status: "error",
      message: "Unable to create application.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| CUSTOMER - GET APPLICATION BY ORDER NUMBER + PHONE
|--------------------------------------------------------------------------
*/

router.get("/track", async (req, res) => {
  try {
    const { order_number, phone } = req.query;

    if (!trackArgs(order_number, phone)) {
      return res.status(400).json({
        status: "error",
        message: "Order number and phone are required.",
      });
    }

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(
        "id,order_number,service,status,payment_status,amount,created_at,updated_at",
      )
      .eq("order_number", String(order_number).trim())
      .eq("phone", String(phone).trim())
      .maybeSingle();

    if (orderError) {
      throw orderError;
    }

    if (!order) {
      return res.status(404).json({
        status: "error",
        message: "Application not found.",
      });
    }

    const { data: application, error: applicationError } = await supabase
      .from("service_applications")
      .select("application_type,application_name,application_status,created_at")
      .eq("order_id", order.id)
      .maybeSingle();

    if (applicationError) {
      throw applicationError;
    }

    const { data: documents, error: documentsError } = await supabase
      .from("order_documents")
      .select(
        `
          id,
          original_name,
          file_type,
          file_size,
          required_document_name,
          document_category,
          is_application_document,
          created_at
        `,
      )
      .eq("order_id", order.id)
      .eq("is_application_document", true)
      .order("created_at", {
        ascending: true,
      });

    if (documentsError) {
      throw documentsError;
    }

    return res.json({
      status: "ok",

      order: {
        order_number: order.order_number,
        service: order.service,
        status: order.status,
        payment_status: order.payment_status,
        amount: order.amount,
        created_at: order.created_at,
        updated_at: order.updated_at,
      },
      application,

      documents: documents || [],
    });
  } catch (error) {
    failure("Track application error:", error);

    return res.status(500).json({
      status: "error",
      message: "Unable to track application.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| ADMIN - GET ALL APPLICATIONS
|--------------------------------------------------------------------------
*/

router.get("/admin/all", adminAuth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("service_applications")
      .select(
        `
          *,
          orders (
            id,
            order_number,
            customer_name,
            phone,
            customer_email,
            status,
            payment_status,
            amount,
            created_at,
            updated_at
          )
        `,
      )
      .order("created_at", {
        ascending: false,
      });

    if (error) {
      throw error;
    }

    return res.json({
      status: "ok",
      applications: data || [],
    });
  } catch (error) {
    failure("Admin applications error:", error);

    return res.status(500).json({
      status: "error",
      message: "Unable to load applications.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| ADMIN - UPDATE APPLICATION STATUS
|--------------------------------------------------------------------------
*/

router.patch("/admin/:applicationId/status", adminAuth, async (req, res) => {
  try {
    const { applicationId } = req.params;

    const { status, admin_notes } = req.body || {};

    if (!APPLICATION_STATUSES.includes(status)) {
      return res.status(400).json({
        status: "error",
        message: "Invalid application status.",
      });
    }

    const updateData = {
      application_status: status,

      updated_at: new Date().toISOString(),
    };

    if (admin_notes !== undefined) {
      updateData.admin_notes = clean(admin_notes);
    }

    if (status === "submitted") {
      updateData.submitted_at = new Date().toISOString();
    }

    if (status === "completed") {
      updateData.completed_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("service_applications")
      .update(updateData)
      .eq("id", applicationId)
      .select()
      .single();

    if (error) {
      throw error;
    }

    return res.json({
      status: "ok",

      message: "Application status updated.",

      application: data,
    });
  } catch (error) {
    failure("Application status error:", error);

    return res.status(500).json({
      status: "error",
      message: "Unable to update application status.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| ADMIN - GET APPLICATION DOCUMENTS
|--------------------------------------------------------------------------
*/

router.get("/admin/:applicationId/documents", adminAuth, async (req, res) => {
  try {
    const { applicationId } = req.params;

    const { data, error } = await supabase
      .from("order_documents")
      .select(
        `
          id,
          order_id,
          application_id,
          original_name,
          storage_path,
          file_type,
          file_size,
          required_document_name,
          document_category,
          is_application_document,
          created_at
        `,
      )
      .eq("application_id", applicationId)
      .eq("is_application_document", true)
      .order("created_at", {
        ascending: true,
      });

    if (error) {
      throw error;
    }

    return res.json({
      status: "ok",
      documents: data || [],
    });
  } catch (error) {
    failure("Application documents error:", error);

    return res.status(500).json({
      status: "error",
      message: "Unable to load application documents.",
    });
  }
});

/*
|--------------------------------------------------------------------------
| ADMIN - VIEW APPLICATION DOCUMENT
|--------------------------------------------------------------------------
*/

router.get("/admin/document/:documentId", adminAuth, async (req, res) => {
  try {
    const { documentId } = req.params;

    const { data: document, error } = await supabase
      .from("order_documents")
      .select(
        `
          id,
          application_id,
          original_name,
          delete_at,
          created_at,
          storage_path,
          file_type
        `,
      )
      .eq("id", documentId)
      .eq("is_application_document", true)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!document) {
      return res.status(404).json({
        status: "error",
        message: "Application document not found.",
      });
    }

    const ttl = signedLifetime(document);
    if (!ttl)
      return res
        .status(410)
        .json({ status: "error", message: "This document has expired." });
    const { data: signedUrl, error: signedUrlError } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(document.storage_path, ttl, { download: true });

    if (signedUrlError) {
      throw signedUrlError;
    }

    return res.json({
      status: "ok",

      document: {
        id: document.id,

        application_id: document.application_id,

        original_name: document.original_name,

        file_type: document.file_type,

        url: signedUrl.signedUrl,

        expires_in: ttl,
      },
    });
  } catch (error) {
    failure("Application document error:", error);

    return res.status(500).json({
      status: "error",
      message: "Unable to open application document.",
    });
  }
});

export default router;
