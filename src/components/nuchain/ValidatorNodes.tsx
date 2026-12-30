import React, { useState } from 'react';
import { useValidatorFeed } from '../../services/validatorFeed';
import ChainValidators from '../validators/ChainValidators';

const ValidatorNodes: React.FC = () => {
  const { chains, loaded } = useValidatorFeed();
  const [picked, setPicked] = useState<string | null>(null);
  const nu = chains.find((c) => c.symbol === 'NU');
  if (!nu) return <p className="text-slate-400 py-10 text-center">{loaded ? "Can't reach the validator feed. Trying again every few seconds." : 'Loading validators...'}</p>;
  return <ChainValidators chain={nu} picked={picked} onPick={setPicked} />;
};

export default ValidatorNodes;
