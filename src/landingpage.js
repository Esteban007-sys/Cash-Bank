const reviewCards = Array.from(document.querySelectorAll(".review-card"));
const reviewDots = Array.from(document.querySelectorAll(".carousel-dots button"));
const previousButton = document.querySelector(".carousel-previous");
const nextButton = document.querySelector(".carousel-next");
const reviewTrack = document.querySelector("#review-track");

if (reviewTrack && reviewCards.length && reviewDots.length && previousButton && nextButton) {
  let activeReview = 0;

  const showReview = (index) => {
    activeReview = (index + reviewCards.length) % reviewCards.length;
    reviewTrack.style.transform = `translateX(-${activeReview * 100}%)`;

    reviewCards.forEach((card, cardIndex) => {
      card.setAttribute("aria-hidden", String(cardIndex !== activeReview));
    });

    reviewDots.forEach((dot, dotIndex) => {
      if (dotIndex === activeReview) {
        dot.setAttribute("aria-current", "true");
      } else {
        dot.removeAttribute("aria-current");
      }
    });
  };

  previousButton.addEventListener("click", () => showReview(activeReview - 1));
  nextButton.addEventListener("click", () => showReview(activeReview + 1));
  reviewDots.forEach((dot, index) => {
    dot.addEventListener("click", () => showReview(index));
  });

  showReview(0);
}
