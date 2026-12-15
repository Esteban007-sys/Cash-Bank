export function initAvatarNavigation() {
  const avatars = document.querySelectorAll(".user-avatar, #topbar-user-avatar");
  if (!avatars.length) return;

  const isInsidePagesSubfolder = window.location.pathname.includes("/src/pages/");
  const profilePath = window.location.pathname.includes("/src/pages/perfil/")
    ? "./perfil.html"
    : isInsidePagesSubfolder
      ? "../perfil/perfil.html"
      : "./src/pages/perfil/perfil.html";

  avatars.forEach((avatar) => {
    avatar.style.cursor = "pointer";
    avatar.setAttribute("role", "link");
    avatar.setAttribute("tabindex", "0");
    avatar.setAttribute("title", "Ir a mi perfil - Cash Bank");

    const goToProfile = (event) => {
      event.preventDefault();
      if (!window.location.pathname.endsWith("/perfil/perfil.html")) {
        window.location.href = profilePath;
      }
    };

    avatar.addEventListener("click", goToProfile);
    avatar.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        goToProfile(event);
      }
    });
  });
}

initAvatarNavigation();