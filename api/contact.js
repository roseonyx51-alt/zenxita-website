
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });
  }

  const { name, email, subject, message, website } = req.body || {};

  // Honeypot field: real visitors leave this blank; bots often fill it.
  if (typeof website === "string" && website.trim() !== "") {
    return res.status(200).json({ success: true, message: "Your enquiry has been received." });
  }

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof subject !== "string" ||
    typeof message !== "string"
  ) {
    return res.status(400).json({
      success: false,
      message: "Please complete all fields."
    });
  }

  const enquiry = {
    name: name.trim(),
    email: email.trim().toLowerCase(),
    subject: subject.trim(),
    message: message.trim()
  };

  if (
    enquiry.name.length < 2 ||
    enquiry.name.length > 100 ||
    enquiry.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(enquiry.email) ||
    enquiry.subject.length < 2 ||
    enquiry.subject.length > 150 ||
    enquiry.message.length < 10 ||
    enquiry.message.length > 5000
  ) {
    return res.status(400).json({
      success: false,
      message: "Please check your details and try again."
    });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    return res.status(500).json({
      success: false,
      message: "The enquiry service is not configured yet."
    });
  }

  try {
    // SAVE ENQUIRY IN SUPABASE
    const dbResponse = await fetch(
      `${supabaseUrl}/rest/v1/contacts`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": serviceKey,
          "Authorization": `Bearer ${serviceKey}`,
          "Prefer": "return=minimal"
        },
        body: JSON.stringify(enquiry)
      }
    );

    if (!dbResponse.ok) {
      throw new Error("Could not save enquiry.");
    }

    // SEND EMAIL NOTIFICATION THROUGH EMAILJS
    const {
      EMAILJS_SERVICE_ID,
      EMAILJS_TEMPLATE_ID,
      EMAILJS_PUBLIC_KEY
    } = process.env;

    if (
      EMAILJS_SERVICE_ID &&
      EMAILJS_TEMPLATE_ID &&
      EMAILJS_PUBLIC_KEY
    ) {
      try {
        const emailResponse = await fetch(
          "https://api.emailjs.com/api/v1.0/email/send",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              service_id: EMAILJS_SERVICE_ID,
              template_id: EMAILJS_TEMPLATE_ID,
              user_id: EMAILJS_PUBLIC_KEY,
              template_params: {
                name: enquiry.name,
                email: enquiry.email,
                subject: enquiry.subject,
                message: enquiry.message
              }
            })
          }
        );

        if (!emailResponse.ok) {
          throw new Error("Email notification failed.");
        }
      } catch (emailError) {
        console.error(
          "Email notification error:",
          emailError.message
        );
      }
    } else {
      console.warn("EmailJS configuration is incomplete.");
    }

    return res.status(200).json({
      success: true,
      message: "Your enquiry has been received."
    });

  } catch (error) {
    console.error("Contact API error:", error.message);

    return res.status(500).json({
      success: false,
      message: "We could not receive your enquiry. Please try again."
    });
  }
}
