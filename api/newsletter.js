
import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const { email, website } = req.body || {};

    // Honeypot field: real visitors leave this blank; bots often fill it.
    if (typeof website === "string" && website.trim() !== "") {
      return res.status(200).json({
        success: true,
        message: "Thank you for subscribing to ZENXITA updates!"
      });
    }

    if (!email || typeof email !== "string") {
      return res.status(400).json({
        success: false,
        message: "Please provide your email address."
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (cleanEmail.length > 254 || !emailPattern.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      return res.status(500).json({
        success: false,
        message: "Server configuration is incomplete."
      });
    }

    const supabase = createClient(
      supabaseUrl,
      supabaseKey
    );

    const { error } = await supabase
      .from("newsletter_subscribers")
      .upsert(
        { email: cleanEmail, is_active: true },
        { onConflict: "email", ignoreDuplicates: true }
      );

    if (error) {
      console.error("Newsletter error:", error);

      return res.status(500).json({
        success: false,
        message: "Unable to subscribe right now. Please try again."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Thank you for subscribing to ZENXITA updates!"
    });

  } catch (error) {
    console.error("Server error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong. Please try again later."
    });
  }
}
