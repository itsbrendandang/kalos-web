import { Disclosure } from "@/components/kit/disclosure";
import { PageHeader } from "@/components/kit/page-header";
import { Section } from "@/components/kit/section";
import { TwinTool } from "@/components/twin/twin-tool";

/**
 * The bioprocess digital twin, outside any campaign (POST /api/twin/bioprocess,
 * stateless): upload the time courses of past fed-batch runs, describe the runs
 * you are thinking of making, and the engine fits a fed-batch model and predicts
 * each proposed run with a model band, or says why it will not. A second, slower
 * request checks the model against held-out runs.
 */
export default function TwinPage() {
  return (
    <div className="flex flex-col gap-12">
      <PageHeader
        title="Digital twin"
        description="Fit a fed-batch model to the time courses of your past runs, then see what it predicts for a run you have not made yet. Predictions are always labelled as predictions."
      />
      <Section
        id="twin"
        title="Predict the next run"
        description="Upload biomass, substrate, product and feed rate over time for a few past runs, then describe the runs you are considering. The engine predicts each one, flags any that fall outside what the past runs cover, and refuses when the data cannot support an answer."
      >
        <TwinTool />
        <MethodNote />
      </Section>
    </div>
  );
}

function MethodNote() {
  return (
    <div className="flex flex-col gap-1">
      <p className="max-w-[68ch] text-caption text-fg-muted">
        Method note: the engine&apos;s own evidence for this twin is from simulated cultures only; it has not yet been tested on real fermentation
        data. For development decisions only.
      </p>
      <Disclosure summary="How the twin works">
        <div className="flex max-w-[68ch] flex-col gap-3 text-body text-fg-muted">
          <p>
            <span className="text-fg">Model.</span> A fed-batch bioreactor with four states (biomass, substrate, product, volume): growth
            slows as substrate runs out, product forms with growth and with biomass, and the feed adds substrate and volume. It has no oxygen
            limitation, no inhibition by product or substrate, and no pH or temperature effect.
          </p>
          <p>
            <span className="text-fg">Fit.</span> Five parameters are fitted to all the past runs at once. The engine then checks whether
            those runs can tell the parameters apart; when they cannot, it predicts nothing and says what kind of run would help.
          </p>
          <p>
            <span className="text-fg">Prediction.</span> The fitted model is run forward for each proposed run. The band spreads the
            uncertainty in the fitted parameters and the scatter of the past runs around the fit. It does not include how wrong the model
            may be for your culture.
          </p>
          <p>
            <span className="text-fg">Check.</span> Each past run is set aside and predicted from the others, and the engine reports how
            often the held-out values fell inside the band. That measured rate, not the band&apos;s nominal level, is what to rely on.
          </p>
          <p>
            <span className="text-fg">Storage.</span> Nothing is stored: the sheet is used for one answer and discarded.
          </p>
        </div>
      </Disclosure>
    </div>
  );
}
