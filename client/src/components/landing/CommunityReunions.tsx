import React from "react";
import { motion } from "motion/react";

export const CommunityReunions: React.FC = () => {

  return (
    <section className="relative w-full bg-neutral-950 text-neutral-100 overflow-hidden py-24 sm:py-32 lg:py-40 flex flex-col justify-center items-center select-none">
      <div className="relative z-10 w-full px-2 sm:px-6 flex flex-col items-center justify-center text-center">
        <motion.h2
          initial={{ opacity: 0, scale: 0.92, y: 30 }}
          whileInView={{ opacity: 1, scale: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="w-full text-[clamp(2.8rem,11.5vw,13.5rem)] font-black uppercase tracking-tighter leading-[0.88] text-center"
        >
          <span className="inline-block text-neutral-100">
            LOST
          </span>{" "}
          <span className="inline-block text-[#E5192D]">
            AND
          </span>{" "}
          <span className="inline-block text-neutral-100">
            FOUND
          </span>
        </motion.h2>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.35 }}
          className="mt-8 sm:mt-10 flex items-center justify-center px-4"
        >

        </motion.div>
      </div>
    </section>
  );
};
