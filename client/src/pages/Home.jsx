
import React from "react";

import HeroSection from "../components/HeroSection";
import FeaturedSection from "../components/FeaturedSection";
import RecommendedSection from "../components/RecommendedSection";
import TrailersSection from "../components/TrailersSection";
import UpcomingBollywoodSection from "../components/UpcomingBollywoodSection";

const Home = () => {
  return (
    <>
      {/* Hero: Scheduled movies + upcoming fallback */}
      <HeroSection />

      {/* Movies added by admin */}
      <FeaturedSection />

      {/* Upcoming Bollywood movies from TMDB */}
      <UpcomingBollywoodSection />

      {/* Personalized movie recommendations */}
      <RecommendedSection />

      {/* Movie trailers */}
      <TrailersSection />
    </>
  );
};

export default Home;
