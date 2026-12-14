document.addEventListener("DOMContentLoaded", () => {
  // PAGE LOADER
  const loader = document.querySelector(".loader");

  if (loader) {
    setTimeout(() => {
      loader.classList.add("hidden");
    }, 500);
  }

  // MOBILE NAVIGATION
  const menuButton = document.querySelector(".menu-toggle");
  const navigation = document.querySelector("#navigation");

  if (menuButton && navigation) {
    menuButton.addEventListener("click", () => {
      const isOpen = navigation.classList.toggle("active");
      menuButton.setAttribute("aria-expanded", String(isOpen));
    });

    navigation.querySelectorAll("a").forEach(link => {
      link.addEventListener("click", () => {
        navigation.classList.remove("active");
        menuButton.setAttribute("aria-expanded", "false");
      });
    });
  }

  // DARK AND LIGHT THEME
  const themeButton = document.querySelector(".theme-toggle");

  function applyTheme(theme) {
    document.body.classList.toggle(
      "light-theme",
      theme === "light"
    );

    if (themeButton) {
      themeButton.setAttribute(
        "aria-label",
        theme === "light" ? "Switch to dark theme" : "Switch to light theme"
      );
    }
  }

  let savedTheme = "dark";

  try {
    savedTheme = localStorage.getItem("zenxita-theme") || "dark";
  } catch (error) {
    console.warn("Theme preference unavailable.");
  }

  applyTheme(savedTheme);

  if (themeButton) {
    themeButton.addEventListener("click", () => {
      const nextTheme =
        document.body.classList.contains("light-theme")
          ? "dark"
          : "light";

      applyTheme(nextTheme);

      try {
        localStorage.setItem("zenxita-theme", nextTheme);
      } catch (error) {
        console.warn("Could not save theme preference.");
      }
    });
  }

  // PUBLIC COMPANY SETTINGS
  async function applyCompanySettings() {
    try {
      const response = await fetch("/api/site-settings", { cache: "no-store" });
      if (!response.ok) return;
      const result = await response.json();
      const settings = result.settings || {};
      const companyName = document.getElementById("companyName");
      if (companyName && settings.company_name) companyName.textContent = settings.company_name;

      const homepageTitle = document.getElementById("homepageTitle");
      if (homepageTitle && settings.homepage_title) homepageTitle.textContent = settings.homepage_title;
      const homepageTitleAccent = document.getElementById("homepageTitleAccent");
      if (homepageTitleAccent && settings.homepage_title_accent) homepageTitleAccent.textContent = settings.homepage_title_accent;
      const homepageDescription = document.getElementById("homepageDescription");
      if (homepageDescription && settings.homepage_description) homepageDescription.textContent = settings.homepage_description;
      const homepageCtaText = document.getElementById("homepageCtaText");
      if (homepageCtaText && settings.homepage_cta_text) homepageCtaText.textContent = settings.homepage_cta_text;
      const homepageCta = document.getElementById("homepageCta");
      if (homepageCta && settings.homepage_cta_url) homepageCta.href = settings.homepage_cta_url;
      const phone = document.getElementById("companyPhone");
      if (phone && settings.contact_phone) {
        phone.textContent = settings.contact_phone;
        phone.href = "tel:" + settings.contact_phone.replace(/[^+0-9]/g, "");
      }
      const email = document.getElementById("companyEmail");
      if (email) {
        if (settings.contact_email) {
          email.textContent = settings.contact_email;
          email.innerHTML = "";
          const link = document.createElement("a");
          link.href = "mailto:" + settings.contact_email;
          link.textContent = settings.contact_email;
          email.appendChild(link);
        } else {
          email.textContent = "Email address to be announced.";
        }
      }
      const socialLinks = [
        ["companyLinkedIn", settings.linkedin_url],
        ["companyInstagram", settings.instagram_url],
        ["companyX", settings.x_url]
      ];
      socialLinks.forEach(([id, url]) => {
        const link = document.getElementById(id);
        if (link) {
          if (url) {
            link.href = url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
          } else {
            link.removeAttribute("href");
          }
        }
      });
      if (settings.company_name) document.title = document.title.replace("ZENXITA", settings.company_name);
      if (settings.seo_title) document.title = settings.seo_title;
      const setMeta = (selector, attribute, value) => {
        if (!value) return;
        let tag = document.head.querySelector(selector);
        if (!tag) {
          tag = document.createElement("meta");
          const parts = selector.match(/\[(name|property)="([^"]+)"\]/);
          if (parts) tag.setAttribute(parts[1], parts[2]);
          document.head.appendChild(tag);
        }
        tag.setAttribute("content", value);
      };
      setMeta('meta[name="description"]', "name", settings.seo_description);
      setMeta('meta[property="og:title"]', "property", settings.seo_title || settings.company_name);
      setMeta('meta[property="og:description"]', "property", settings.seo_description);
      setMeta('meta[property="og:image"]', "property", settings.og_image_url);
      setMeta('meta[name="twitter:card"]', "name", settings.og_image_url ? "summary_large_image" : "summary");
      setMeta('meta[name="twitter:title"]', "name", settings.seo_title || settings.company_name);
      setMeta('meta[name="twitter:description"]', "name", settings.seo_description);
      setMeta('meta[name="twitter:image"]', "name", settings.og_image_url);
    } catch (error) {
      console.warn("Company settings could not be loaded.");
    }
  }

  applyCompanySettings();

  // CONTACT FORM SUBMISSION
  const contactForm = document.getElementById("contactForm");
  const contactStatus = document.getElementById("contactMessageStatus");

  if (contactForm && contactStatus) {
    contactForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submitButton = contactForm.querySelector('button[type="submit"]');
      const originalText = submitButton ? submitButton.textContent : "";
      contactStatus.textContent = "Sending your enquiry...";
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Sending...";
      }

      try {
        const formData = new FormData(contactForm);
        const response = await fetch("/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(formData.entries()))
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to send your enquiry.");
        }
        contactStatus.textContent = result.message || "Your enquiry has been received.";
        contactForm.reset();
      } catch (error) {
        contactStatus.textContent = error.message || "We could not send your enquiry. Please try again.";
      } finally {
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = originalText;
        }
      }
    });
  }

  // NEWSLETTER FORM SUBMISSION
  const newsletterForm = document.getElementById("newsletterForm");
  const newsletterStatus = document.getElementById("newsletterStatus");

  if (newsletterForm && newsletterStatus) {
    newsletterForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const submitButton = newsletterForm.querySelector('button[type="submit"]');
      const originalText = submitButton ? submitButton.textContent : "";
      newsletterStatus.textContent = "Submitting...";
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Submitting...";
      }

      try {
        const formData = new FormData(newsletterForm);
        const response = await fetch("/api/newsletter", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(formData.entries()))
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to subscribe right now.");
        }
        newsletterStatus.textContent = result.message || "Thank you for subscribing.";
        newsletterForm.reset();
      } catch (error) {
        newsletterStatus.textContent = error.message || "Something went wrong. Please try again.";
      } finally {
        if (submitButton) {
          submitButton.disabled = false;
          submitButton.textContent = originalText;
        }
      }
    });
  }

  // CURRENT YEAR
  const year = document.querySelector("#currentYear");

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  // COOKIE NOTICE
  const cookieNotice = document.querySelector(".cookie-notice");
  const cookieButton = document.querySelector("#acceptCookies");

  let noticeAccepted = false;

  try {
    noticeAccepted =
      localStorage.getItem("zenxita-cookie-notice") === "accepted";
  } catch (error) {
    console.warn("Cookie preference unavailable.");
  }

  if (cookieNotice && !noticeAccepted) {
    cookieNotice.hidden = false;
  }

  if (cookieButton && cookieNotice) {
    cookieButton.addEventListener("click", () => {
      cookieNotice.hidden = true;

      try {
        localStorage.setItem("zenxita-cookie-notice", "accepted");
      } catch (error) {
        console.warn("Could not save cookie preference.");
      }
      cookieNotice.classList.remove("show");
    });
  }

  if (cookieNotice && !noticeAccepted) {
    cookieNotice.classList.add("show");
  }
});
