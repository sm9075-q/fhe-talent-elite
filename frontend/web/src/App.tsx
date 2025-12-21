import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TalentData {
  id: string;
  name: string;
  skillLevel: number;
  reputation: number;
  contributionCount: number;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [talents, setTalents] = useState<TalentData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTalent, setCreatingTalent] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newTalentData, setNewTalentData] = useState({ name: "", skillLevel: "", reputation: "", contributionCount: "" });
  const [selectedTalent, setSelectedTalent] = useState<TalentData | null>(null);
  const [decryptedData, setDecryptedData] = useState<{ skillLevel: number | null; reputation: number | null }>({ skillLevel: null, reputation: null });
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [operationHistory, setOperationHistory] = useState<string[]>([]);
  const [stats, setStats] = useState({ total: 0, verified: 0, avgSkill: 0, avgReputation: 0 });
  const [searchTerm, setSearchTerm] = useState("");

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
        addToHistory("FHEVM initialized successfully");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTalents([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const talentsList: TalentData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          talentsList.push({
            id: businessId,
            name: businessData.name,
            skillLevel: 0,
            reputation: 0,
            contributionCount: Number(businessData.publicValue1) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setTalents(talentsList);
      calculateStats(talentsList);
      addToHistory(`Loaded ${talentsList.length} talent profiles`);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTalents([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const addToHistory = (message: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setOperationHistory(prev => [`[${timestamp}] ${message}`, ...prev.slice(0, 9)]);
  };

  const calculateStats = (data: TalentData[]) => {
    const total = data.length;
    const verified = data.filter(t => t.isVerified).length;
    const avgSkill = data.length > 0 ? data.reduce((sum, t) => sum + (t.decryptedValue || 0), 0) / data.length : 0;
    const avgReputation = data.length > 0 ? data.reduce((sum, t) => sum + t.publicValue2, 0) / data.length : 0;
    setStats({ total, verified, avgSkill, avgReputation });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createTalent = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingTalent(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating talent with FHE" });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const skillValue = parseInt(newTalentData.skillLevel) || 0;
      const businessId = `talent-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, skillValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newTalentData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newTalentData.contributionCount) || 0,
        parseInt(newTalentData.reputation) || 0,
        "Talent Identity"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting confirmation" });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Talent created" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      addToHistory(`Created talent: ${newTalentData.name}`);
      await loadData();
      setShowCreateModal(false);
      setNewTalentData({ name: "", skillLevel: "", reputation: "", contributionCount: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTalent(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption" });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      addToHistory(`Decrypted data for ${businessId}: ${clearValue}`);
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) throw new Error("No contract");
      
      const available = await contract.isAvailable();
      
      setTransactionStatus({ 
        visible: true, 
        status: "success", 
        message: available ? "System available" : "System unavailable" 
      });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      addToHistory(`Checked system availability: ${available}`);
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const filteredTalents = talents.filter(talent =>
    talent.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    talent.id.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted talent system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE Talent Elite</h1>
          <p>Confidential On-chain Talent Identity</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailable} 
            className="check-btn"
          >
            Check System
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
          >
            + Add Talent
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to enable FHE operations
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Required</h3>
              <p>Connect your wallet to:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Use the button in top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE</h4>
                    <p>FHEVM initializes automatically</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">3</div>
                  <div className="step-content">
                    <h4>Start Using</h4>
                    <p>Create or decrypt talent data</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="main-content-container">
        <div className="profile-section">
          <div className="profile-card">
            <div className="profile-header">
              <div className="profile-avatar"></div>
              <div className="profile-info">
                <h2>Talent Identity Elite</h2>
                <p>FHE Protected Developer Profiles</p>
                <div className="profile-stats">
                  <div className="stat">
                    <span className="stat-value">{stats.total}</span>
                    <span className="stat-label">Total</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">{stats.verified}</span>
                    <span className="stat-label">Verified</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">{stats.avgSkill.toFixed(1)}</span>
                    <span className="stat-label">Avg Skill</span>
                  </div>
                  <div className="stat">
                    <span className="stat-value">{stats.avgReputation.toFixed(1)}</span>
                    <span className="stat-label">Avg Rep</span>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="profile-details">
              <div className="detail-row">
                <span className="detail-label">Encryption</span>
                <span className="detail-value">FHE Full Homomorphic</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Data Type</span>
                <span className="detail-value">Integer Numbers</span>
              </div>
              <div className="detail-row">
                <span className="detail-label">Privacy</span>
                <span className="detail-value">Zero-Knowledge</span>
              </div>
            </div>
            
            <div className="fhe-flow">
              <div className="flow-step">
                <div className="step-icon">🔐</div>
                <div className="step-content">
                  <h4>Encrypt</h4>
                  <p>Integer data encrypted with FHE</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">⛓️</div>
                <div className="step-content">
                  <h4>Store</h4>
                  <p>On-chain storage</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">🔓</div>
                <div className="step-content">
                  <h4>Decrypt</h4>
                  <p>Offline decryption</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">✓</div>
                <div className="step-content">
                  <h4>Verify</h4>
                  <p>On-chain verification</p>
                </div>
              </div>
            </div>
          </div>
          
          <div className="chart-section">
            <h3>Skill Distribution</h3>
            <div className="chart-container">
              {talents.map((talent, index) => (
                <div 
                  key={index} 
                  className="chart-bar"
                  style={{ 
                    height: `${(talent.decryptedValue || talent.publicValue1) * 10}px`,
                    backgroundColor: talent.isVerified ? '#3498db' : '#2ecc71'
                  }}
                  title={`${talent.name}: ${talent.decryptedValue || talent.publicValue1}`}
                >
                  <span className="bar-label">{talent.name.charAt(0)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
        
        <div className="talents-section">
          <div className="section-header">
            <h2>Talent Profiles</h2>
            <div className="header-controls">
              <input
                type="text"
                placeholder="Search talents..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="search-input"
              />
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "..." : "Refresh"}
              </button>
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet to enable:</p>
                <ul>
                  <li>• Create talent profiles with FHE</li>
                  <li>• Decrypt encrypted data</li>
                  <li>• Verify on-chain data</li>
                </ul>
              </div>
            </div>
          )}
          
          <div className="talents-grid">
            {filteredTalents.length === 0 ? (
              <div className="no-talents">
                <p>No talent profiles found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet" : !isInitialized ? "FHEVM initializing" : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Add First Talent"}
                </button>
              </div>
            ) : filteredTalents.map((talent, index) => (
              <div 
                className={`talent-card ${talent.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedTalent(talent)}
              >
                <div className="card-header">
                  <div className="talent-avatar"></div>
                  <div className="talent-name">{talent.name}</div>
                  {talent.isVerified && <span className="verified-badge">✓ Verified</span>}
                </div>
                <div className="card-content">
                  <div className="data-row">
                    <span>Skill Level:</span>
                    <span className="data-value">
                      {talent.isVerified ? 
                        `${talent.decryptedValue}` : 
                        "🔒 Encrypted"}
                    </span>
                  </div>
                  <div className="data-row">
                    <span>Contributions:</span>
                    <span>{talent.publicValue1}</span>
                  </div>
                  <div className="data-row">
                    <span>Reputation:</span>
                    <span>{talent.publicValue2}</span>
                  </div>
                  <div className="data-row">
                    <span>Created:</span>
                    <span>{new Date(talent.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="card-footer">
                  {!isConnected ? (
                    <button className="action-btn disabled">Connect to Decrypt</button>
                  ) : (
                    <button 
                      className={`action-btn ${talent.isVerified ? 'verified' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptClick(talent.id);
                      }}
                      disabled={isDecrypting}
                    >
                      {talent.isVerified ? 'Verified' : 'Decrypt'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        
        <div className="history-section">
          <h3>Operation History</h3>
          <div className="history-list">
            {operationHistory.length === 0 ? (
              <p className="empty-history">No operations yet</p>
            ) : (
              operationHistory.map((item, index) => (
                <div key={index} className="history-item">
                  {item}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateTalent 
          onSubmit={createTalent} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingTalent} 
          talentData={newTalentData} 
          setTalentData={setNewTalentData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedTalent && (
        <TalentDetailModal 
          talent={selectedTalent} 
          onClose={() => { 
            setSelectedTalent(null); 
            setDecryptedData({ skillLevel: null, reputation: null }); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedTalent.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateTalent: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  talentData: any;
  setTalentData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, talentData, setTalentData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    if (name === 'skillLevel' || name === 'reputation' || name === 'contributionCount') {
      const intValue = value.replace(/[^\d]/g, '');
      setTalentData({ ...talentData, [name]: intValue });
    } else {
      setTalentData({ ...talentData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-talent-modal">
        <div className="modal-header">
          <h2>New Talent Profile</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Protection</strong>
            <p>Skill level will be encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Name *</label>
            <input 
              type="text" 
              name="name" 
              value={talentData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Skill Level (Integer) *</label>
            <input 
              type="number" 
              name="skillLevel" 
              value={talentData.skillLevel} 
              onChange={handleChange} 
              placeholder="Enter skill level..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Reputation Score *</label>
            <input 
              type="number" 
              min="0" 
              max="100" 
              name="reputation" 
              value={talentData.reputation} 
              onChange={handleChange} 
              placeholder="Enter reputation..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
          
          <div className="form-group">
            <label>Contributions *</label>
            <input 
              type="number" 
              min="0" 
              name="contributionCount" 
              value={talentData.contributionCount} 
              onChange={handleChange} 
              placeholder="Enter contributions..." 
            />
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !talentData.name || !talentData.skillLevel || !talentData.reputation || !talentData.contributionCount} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Profile"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TalentDetailModal: React.FC<{
  talent: TalentData;
  onClose: () => void;
  decryptedData: { skillLevel: number | null; reputation: number | null };
  setDecryptedData: (value: { skillLevel: number | null; reputation: number | null }) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ talent, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) return;
    if (!isFhevmInitialized) return;
    
    if (decryptedData.skillLevel !== null) { 
      setDecryptedData({ skillLevel: null, reputation: null }); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData({ skillLevel: decrypted, reputation: decrypted });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="talent-detail-modal">
        <div className="modal-header">
          <h2>Talent Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="talent-info">
            <div className="info-item">
              <span>Name:</span>
              <strong>{talent.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{talent.creator.substring(0, 6)}...{talent.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(talent.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Contributions:</span>
              <strong>{talent.publicValue1}</strong>
            </div>
            <div className="info-item">
              <span>Reputation:</span>
              <strong>{talent.publicValue2}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Skill Data</h3>
            
            <div className="data-row">
              <div className="data-label">Skill Level:</div>
              <div className="data-value">
                {talent.isVerified && talent.decryptedValue ? 
                  `${talent.decryptedValue} (Verified)` : 
                  decryptedData.skillLevel !== null ? 
                  `${decryptedData.skillLevel} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet"
                >
                  🔐 Connect
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ ...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(talent.isVerified || decryptedData.skillLevel !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 ..."
                  ) : talent.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData.skillLevel !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Process</strong>
                <p>Data encrypted on-chain. Click verify to perform offline decryption and on-chain verification.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Wallet required</p>
                )}
              </div>
            </div>
          </div>
          
          {(talent.isVerified || decryptedData.skillLevel !== null) && (
            <div className="analysis-section">
              <h3>Skill Analysis</h3>
              <div className="skill-meter">
                <div 
                  className="skill-level"
                  style={{ 
                    width: `${((talent.isVerified ? talent.decryptedValue! : decryptedData.skillLevel!) / 10) * 100}%` 
                  }}
                >
                  <span>Skill Level: {talent.isVerified ? talent.decryptedValue : decryptedData.skillLevel}</span>
                </div>
              </div>
              
              <div className="comparison">
                <div className="comparison-item">
                  <span>Skill:</span>
                  <strong>
                    {talent.isVerified ? 
                      `${talent.decryptedValue}` : 
                      `${decryptedData.skillLevel}`
                    }
                  </strong>
                  <span className={`data-badge ${talent.isVerified ? 'verified' : 'local'}`}>
                    {talent.isVerified ? 'Verified' : 'Local'}
                  </span>
                </div>
                <div className="comparison-item">
                  <span>Contributions:</span>
                  <strong>{talent.publicValue1}</strong>
                  <span className="data-badge public">Public</span>
                </div>
                <div className="comparison-item">
                  <span>Reputation:</span>
                  <strong>{talent.publicValue2}</strong>
                  <span className="data-badge public">Public</span>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!talent.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;