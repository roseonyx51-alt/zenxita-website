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
  const navigation = document.querySelector(".nav-links");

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
    document.documentElement.classList.toggle(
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
        document.documentElement.classList.contains("light-theme")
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

  // CURRENT YEAR
  const year = document.querySelector("#currentYear");

  if (year) {
    year.textContent = new Date().getFullYear();
  }

  // COOKIE NOTICE
  const cookieNotice = document.querySelector(".cookie-notice");
  const cookieButton = document.querySelector(".cookie-accept");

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
