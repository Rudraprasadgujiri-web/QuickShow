
import React from "react";

import HeroSection from "../components/HeroSection";
import FeaturedSection from "../components/FeaturedSection";
import RecommendedSection from "../components/RecommendedSection";
import TrailersSection from "../components/TrailersSection";

const Home = () => {
  return (
    <>
      {/* Hero slider */}
      <HeroSection />

      {/* Now Showing and Upcoming Movies */}
      <FeaturedSection />

      {/* Personalized recommendations */}
      <RecommendedSection />

      {/* Movie trailers */}
      <TrailersSection />
    </>
  );
};

export default Home;
